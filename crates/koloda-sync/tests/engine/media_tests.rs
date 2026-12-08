//! Audio and video transfers over the media routes (`crates/koloda-sync-proto/PROTOCOL.md` §Media routes).

use std::time::Duration;

use koloda::repo::attachments::get_attachment_bytes;
use koloda_sync::runner::Budget;
use koloda_sync::transport::Method;
use koloda_sync_proto::transport::{ErrorCode, MediaInfo, MAX_MEDIA_CHUNK_BYTES};
use uuid::Uuid;

use crate::common::{error_reply, Device, Fault, Space};
use crate::fixtures::links;

const MEDIA: &str = "/media/";
// WHY: one chunk and a few bytes, so the upload takes two.
const VIDEO_BYTES: usize = MAX_MEDIA_CHUNK_BYTES + 5;

impl Device {
    /// The offsets of the chunks the device sent, in order.
    fn chunk_offsets(&self) -> Vec<u64> {
        self.transport
            .sent()
            .iter()
            .filter(|request| request.method == Method::Put && request.url.contains(MEDIA))
            .map(|request| {
                let (_, offset) = request.url.split_once("offset=").expect("a chunk names its offset");
                offset.parse().expect("the offset is a number")
            })
            .collect()
    }
}

/// The card media file the server stores under `id`, or `None` while it stores none.
fn stored(space: &Space, id: &str) -> Option<(MediaInfo, Vec<u8>)> {
    let space_id = Uuid::from_bytes(space.raw.space_id);
    let (status, reply) = space.server.call::<MediaInfo>(
        Method::Get,
        &format!("/v1/spaces/{space_id}/media/{id}"),
        &space.raw.token,
    );
    if status == 404 {
        return None;
    }
    let file = space
        .server
        .generation_dir()
        .join("attachments")
        .join(space_id.to_string())
        .join(id);
    let bytes = std::fs::read(file).expect("the stored file reads");
    reply.ok.map(|info| (info, bytes))
}

fn video_card(device: &Device, seed: u64) -> String {
    let library = device.library();
    let video = device.add_video(seed, VIDEO_BYTES);
    device.add_card(&library.deck, &library.template, &links(&[&video]));
    video
}

fn file_bytes(device: &Device, id: &str) -> Vec<u8> {
    let path = device.db.media_dir().join(id);
    std::fs::read(path).expect("the device's file reads")
}

#[test]
fn a_video_goes_up_in_chunks_from_its_file() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 1);

    a.engine.sync_now().expect("A syncs");

    let (info, bytes) = stored(&space, &video).expect("the server stores the video");
    assert_eq!((info.mime.as_str(), info.size), ("video/webm", VIDEO_BYTES as u64));
    assert_eq!(bytes, file_bytes(a, &video));
    assert_eq!(a.chunk_offsets(), vec![0, MAX_MEDIA_CHUNK_BYTES as u64]);
    assert_eq!(a.queued(), (0, 0));
    assert_eq!(
        get_attachment_bytes(&a.db, &video).expect("bytes read"),
        None,
        "video has no bytes row"
    );
}

#[test]
fn an_upload_a_spent_tick_cut_short_resumes_from_the_offset_the_server_holds() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 2);

    // WHY: room for the rounds and one chunk; the chunk spends the rest, so the next request finds the tick spent.
    let first = a
        .engine
        .tick(Budget {
            wall: Duration::from_secs(60),
            body_bytes: 1024 * 1024,
        })
        .expect("the tick runs");
    assert!(!first.is_done);
    assert_eq!(stored(&space, &video), None);
    assert_eq!(a.queued(), (1, 0), "the upload stays due");

    let second = a
        .engine
        .tick(Budget {
            wall: Duration::from_secs(60),
            body_bytes: usize::MAX,
        })
        .expect("the tick runs");

    assert!(second.is_done);
    assert_eq!(
        a.chunk_offsets(),
        vec![0, MAX_MEDIA_CHUNK_BYTES as u64],
        "the first chunk goes once"
    );
    assert_eq!(
        stored(&space, &video).expect("the server stores the video").1,
        file_bytes(a, &video)
    );
}

#[test]
fn a_chunk_whose_reply_was_lost_is_stored_once() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 3);
    a.transport.fault_when(Method::Put, MEDIA, Fault::LoseReply);

    a.engine.sync_now().expect("A syncs");

    assert_eq!(
        a.chunk_offsets(),
        vec![0, 0, MAX_MEDIA_CHUNK_BYTES as u64],
        "the chunk is sent again, and the server answers the offset it holds"
    );
    assert_eq!(
        stored(&space, &video).expect("the server stores the video").1,
        file_bytes(a, &video)
    );
}

#[test]
fn a_server_without_the_media_routes_keeps_the_video_queued_and_images_still_go() {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    let video = a.add_video(4, 2_000);
    let image = a.add_image(4, 2_000);
    a.add_card(&library.deck, &library.template, &links(&[&video, &image]));
    // WHY: a server from before the media routes answers a route it lacks with `not_found`.
    a.transport
        .fault_when(Method::Post, MEDIA, Fault::Reply(error_reply(404, ErrorCode::NotFound)));

    a.engine.sync_now().expect("A's cycle goes on past the video");

    assert_eq!(a.queued(), (1, 0), "the video waits for its retry");
    let witness = space.server.join(a);
    witness.engine.sync_now().expect("the witness syncs");
    assert!(
        get_attachment_bytes(&witness.db, &image).expect("bytes read").is_some(),
        "the image went up that cycle"
    );
    assert_eq!(stored(&space, &video), None);

    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    a.engine.sync_now().expect("A syncs after the backoff");

    assert_eq!(a.queued(), (0, 0));
    assert_eq!(
        stored(&space, &video).expect("the server stores the video").1,
        file_bytes(a, &video)
    );
}

#[test]
fn an_upload_the_server_removed_starts_again() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 5);
    a.transport
        .fault_when(Method::Put, MEDIA, Fault::Reply(error_reply(404, ErrorCode::NotFound)));

    a.engine.sync_now().expect("A syncs");

    assert_eq!(a.chunk_offsets(), vec![0, 0, MAX_MEDIA_CHUNK_BYTES as u64]);
    assert_eq!(
        stored(&space, &video).expect("the server stores the video").1,
        file_bytes(a, &video)
    );
}

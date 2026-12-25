//! Audio, video, and large image transfers over the media routes
//! (`crates/koloda-sync-proto/PROTOCOL.md` §Media routes).

use std::sync::atomic::Ordering;
use std::time::Duration;

use koloda_sync::images::{ImageDownloads, ImagePolicy};
use koloda_sync::runner::Budget;
use koloda_sync::transport::Method;
use koloda_sync_proto::transport::{ErrorCode, MediaInfo, MAX_ATTACHMENT_BYTES, MAX_MEDIA_CHUNK_BYTES};
use uuid::Uuid;

use crate::common::{error_reply, proxy_page, system_ms, Device, Fault, Space};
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

    /// The offsets of the runs the device asked for, in order.
    fn run_offsets(&self) -> Vec<u64> {
        self.transport
            .sent()
            .iter()
            .filter(|request| request.method == Method::Get && request.url.contains("/bytes?"))
            .map(|request| {
                let (_, query) = request.url.split_once("offset=").expect("a run names its offset");
                let (offset, _) = query.split_once('&').expect("a run names its length");
                offset.parse().expect("the offset is a number")
            })
            .collect()
    }

    fn requests_to(&self, method: Method, pattern: &str) -> usize {
        self.transport
            .sent()
            .iter()
            .filter(|request| request.method == method && request.url.contains(pattern))
            .count()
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
    assert!(witness.file(&image).is_some(), "the image went up that cycle");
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

#[test]
fn a_video_arrives_in_runs_on_another_device() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 6);
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);

    b.engine.sync_now().expect("B syncs");

    assert_eq!(b.file(&video), Some(file_bytes(a, &video)));
    assert_eq!(b.run_offsets(), vec![0, MAX_MEDIA_CHUNK_BYTES as u64]);
    assert_eq!(b.queued(), (0, 0));
}

#[test]
fn a_download_a_spent_tick_cut_short_resumes_from_the_bytes_the_device_holds() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 7);
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);

    let first = b
        .engine
        .tick(Budget {
            wall: Duration::from_secs(60),
            body_bytes: 1024 * 1024,
        })
        .expect("the tick runs");
    assert!(!first.is_done);
    assert_eq!(b.file(&video), None);
    assert_eq!(b.queued(), (0, 1));
    let second = b
        .engine
        .tick(Budget {
            wall: Duration::from_secs(60),
            body_bytes: usize::MAX,
        })
        .expect("the tick runs");

    assert!(second.is_done);
    assert_eq!(b.file(&video), Some(file_bytes(a, &video)));
    assert_eq!(
        b.run_offsets(),
        vec![0, MAX_MEDIA_CHUNK_BYTES as u64],
        "the first run comes once"
    );
    assert_eq!(
        b.requests_to(Method::Get, "/attachments/"),
        1,
        "a fetch that knows its kind skips the image route"
    );
}

#[test]
fn a_transfer_in_chunks_that_gets_further_each_time_waits_only_the_first_step() {
    for method in [Method::Put, Method::Get] {
        let space = Space::new();
        let a = &space.device;
        video_card(a, 11);
        let b = (method == Method::Get).then(|| {
            a.engine.sync_now().expect("A syncs");
            space.server.join(a)
        });
        let device = b.as_ref().unwrap_or(a);
        // WHY: a proxy that cannot reach the server counts as no reply, and the server never sees the chunk. With
        // `Fault::LoseReply` it would take the chunk, so the upload would get further after all.
        let cut_at = |offset: usize| {
            for _ in 0..4 {
                let reply = Fault::Reply(proxy_page(502));
                device.transport.fault_when(method, &format!("offset={offset}"), reply);
            }
            device.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
            device.engine.sync_now().expect_err("the chunk gets no reply");
            let due = device.count("SELECT next_attempt_at FROM sync_attachment_queue");
            due - i64::try_from(system_ms()).expect("now fits")
        };

        let without_progress = [cut_at(0), cut_at(0)];
        let after_a_chunk = cut_at(MAX_MEDIA_CHUNK_BYTES);

        assert!(without_progress[0] <= 60_000, "{method:?}: {without_progress:?}");
        assert!(
            without_progress[1] > 60_000,
            "{method:?}: the wait doubles: {without_progress:?}"
        );
        assert!(
            after_a_chunk <= 60_000,
            "{method:?}: a chunk moved, so the wait starts again: {after_a_chunk}"
        );
    }
}

#[test]
fn a_download_that_does_not_hash_to_its_id_is_discarded() {
    let space = Space::new();
    let a = &space.device;
    let video = video_card(a, 8);
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    b.engine
        .tick(Budget {
            wall: Duration::from_secs(60),
            body_bytes: 1024 * 1024,
        })
        .expect("the tick runs");
    let partial = b.db.media_dir().join(format!(".{video}.part"));
    let mut bytes = std::fs::read(&partial).expect("the download under way reads");
    bytes[100] ^= 0xff;
    std::fs::write(&partial, bytes).expect("the download is damaged");

    b.engine.sync_now().expect("B syncs");

    assert_eq!(b.file(&video), None);
    assert_eq!(b.queued(), (0, 0), "the fetch drops");
    assert!(!partial.exists(), "the damaged download is removed");
}

#[test]
fn a_server_without_the_media_routes_keeps_the_video_waiting_and_the_image_arrives() {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    let video = a.add_video(9, 2_000);
    let image = a.add_image(9, 2_000);
    a.add_card(&library.deck, &library.template, &links(&[&video, &image]));
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    // WHY: a server from before the media routes answers a route it lacks with `not_found`.
    b.transport
        .fault_when(Method::Get, MEDIA, Fault::Reply(error_reply(404, ErrorCode::NotFound)));

    b.engine.sync_now().expect("B syncs");

    assert!(b.file(&image).is_some());
    assert_eq!(b.queued(), (0, 1), "the video waits for its retry");
    assert_eq!(b.run_offsets(), Vec::<u64>::new());
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    b.engine.sync_now().expect("B syncs after the backoff");
    assert_eq!(b.file(&video), Some(file_bytes(a, &video)));
}

#[test]
fn a_video_the_server_fails_on_waits_and_the_image_arrives_that_cycle() {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    let video = video_card(a, 10);
    let image = a.add_image(10, 2_000);
    a.add_card(&library.deck, &library.template, &links(&[&image]));
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    b.transport.fault_when(
        Method::Get,
        "/bytes?",
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );

    b.engine.sync_now().expect("B's cycle goes on past the video");

    assert!(b.file(&image).is_some());
    assert_eq!(b.file(&video), None);
    assert_eq!(b.queued(), (0, 1));
}

#[test]
fn a_download_waits_while_the_disk_has_no_room_for_it() {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    let video = video_card(a, 11);
    let image = a.add_image(11, 2_000);
    a.add_card(&library.deck, &library.template, &links(&[&image]));
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    b.disk.0.store(64 * 1024 * 1024, Ordering::SeqCst);

    b.engine.sync_now().expect("B syncs");

    assert_eq!(b.run_offsets(), Vec::<u64>::new(), "no run is asked for");
    assert!(b.file(&image).is_some(), "an image still arrives");
    assert_eq!(b.queued(), (0, 1));
    b.disk.0.store(u64::MAX, Ordering::SeqCst);
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    b.engine.sync_now().expect("B syncs once there is room");
    assert_eq!(b.file(&video), Some(file_bytes(a, &video)));
}

/// B, joined to a space where A linked a video and an image in one card, before B fetches either.
fn video_and_image(space: &Space, seed: u64) -> (Device, String, String) {
    let a = &space.device;
    let library = a.library();
    let video = a.add_video(seed, 2_000);
    let image = a.add_image(seed, 2_000);
    a.add_card(&library.deck, &library.template, &links(&[&video, &image]));
    a.engine.sync_now().expect("A syncs");
    (space.server.join(a), video, image)
}

fn downloads(policy: ImagePolicy, media_policy: ImagePolicy, is_metered: bool) -> ImageDownloads {
    ImageDownloads {
        policy,
        media_policy,
        is_metered,
    }
}

// WHY: past the image route's cap an image travels as a video does, yet the image policy still decides its download
// (PROTOCOL.md, Download).
#[test]
fn an_image_past_the_image_route_cap_goes_in_chunks_and_arrives_under_the_image_policy() {
    image_goes_in_chunks(|a| a.add_image(15, MAX_ATTACHMENT_BYTES + 1), "image/png");
}

// WHY: the image routes never carry an SVG, so an older app's fetch waits instead of dropping it (PROTOCOL.md, Media
// routes).
#[test]
fn an_svg_goes_in_chunks_and_arrives_under_the_image_policy() {
    image_goes_in_chunks(|a| a.add_svg(16, 1_000), "image/svg+xml");
}

fn image_goes_in_chunks(add: impl Fn(&Device) -> String, mime: &str) {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    let image = add(a);
    a.add_card(&library.deck, &library.template, &links(&[&image]));

    a.engine.sync_now().expect("A syncs");

    let (info, bytes) = stored(&space, &image).expect("the server stores the image");
    assert_eq!(info.mime, mime);
    assert_eq!(bytes, file_bytes(a, &image));
    assert_eq!(a.chunk_offsets(), vec![0]);
    assert_eq!(
        a.requests_to(Method::Put, "/attachments/"),
        0,
        "the image route is not asked"
    );

    let b = space.server.join(a);
    let images_only = downloads(ImagePolicy::Always, ImagePolicy::WhenShown, false);
    b.engine.set_image_downloads(images_only).expect("the policies are set");
    b.engine.sync_now().expect("B syncs");

    assert_eq!(b.file(&image), Some(bytes));
    assert_eq!(b.run_offsets(), vec![0]);
    assert_eq!(b.queued(), (0, 0));
}

#[test]
fn not_on_mobile_data_for_audio_and_video_holds_the_video_and_lets_the_image_arrive() {
    let space = Space::new();
    let (b, video, image) = video_and_image(&space, 12);
    let held = downloads(ImagePolicy::Always, ImagePolicy::Unmetered, true);
    b.engine.set_image_downloads(held).expect("the policies are set");

    b.engine.sync_now().expect("B syncs");

    assert!(b.file(&image).is_some());
    assert_eq!(b.file(&video), None);
    assert_eq!(b.queued(), (0, 1));
    assert_eq!(
        b.run_offsets(),
        Vec::<u64>::new(),
        "the video's kind is learned, and no run is asked for"
    );
    let media_calls = b.requests_to(Method::Get, MEDIA);
    b.engine.sync_now().expect("B syncs again");
    assert_eq!(
        b.requests_to(Method::Get, MEDIA),
        media_calls,
        "a fetch the policy holds does not run again"
    );

    let unmetered = downloads(ImagePolicy::Always, ImagePolicy::Unmetered, false);
    b.engine.set_image_downloads(unmetered).expect("the network changes");
    b.engine.sync_now().expect("B syncs on another network");
    assert_eq!(b.file(&video), Some(file_bytes(&space.device, &video)));
}

#[test]
fn a_fetch_of_unknown_kind_the_image_policy_holds_asks_only_for_its_metadata() {
    let space = Space::new();
    let (b, video, image) = video_and_image(&space, 13);
    let held = downloads(ImagePolicy::Unmetered, ImagePolicy::Always, true);
    b.engine.set_image_downloads(held).expect("the policies are set");

    b.engine.sync_now().expect("B syncs");

    assert_eq!(b.requests_to(Method::Get, "/attachments/"), 0, "no image bytes come");
    assert_eq!(b.file(&video), Some(file_bytes(&space.device, &video)));
    assert_eq!(b.file(&image), None);
    assert_eq!(b.queued(), (0, 1), "the image waits under its policy");

    let unmetered = downloads(ImagePolicy::Unmetered, ImagePolicy::Always, false);
    b.engine.set_image_downloads(unmetered).expect("the network changes");
    b.engine.sync_now().expect("B syncs on another network");
    assert!(b.file(&image).is_some());
}

#[test]
fn when_shown_for_audio_and_video_fetches_a_video_once_a_shown_card_asks_for_it() {
    let space = Space::new();
    let (b, video, image) = video_and_image(&space, 14);
    let when_shown = downloads(ImagePolicy::Always, ImagePolicy::WhenShown, true);
    b.engine.set_image_downloads(when_shown).expect("the policies are set");

    b.engine.sync_now().expect("B syncs");
    let before_asking = b.file(&video);
    b.engine
        .request_images(vec![video.clone()])
        .expect("a shown card asks for its video");
    b.engine.sync_now().expect("B syncs again");

    assert!(b.file(&image).is_some());
    assert_eq!(before_asking, None);
    assert_eq!(b.file(&video), Some(file_bytes(&space.device, &video)));
    assert_eq!(b.queued(), (0, 0));
}

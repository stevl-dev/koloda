//! Chunked media transfer (`crates/koloda-sync-proto/PROTOCOL.md` §Media routes).

use std::fs::OpenOptions;
use std::path::PathBuf;

use axum::http::{Method, StatusCode};
use koloda_sync_proto::transport::{
    AttachmentBody, Empty, ErrorCode, MediaChunk, MediaInfo, MediaUpload, MAX_ATTACHMENT_BYTES, MAX_AUDIO_BYTES,
    MAX_IMAGE_BYTES, MAX_MEDIA_CHUNK_BYTES, MAX_VIDEO_BYTES,
};
use sha2::{Digest, Sha256};

use crate::common::{uuid, Answer, Enrolled, Harness};

const DAY_MS: u64 = 24 * 60 * 60 * 1000;

/// Bytes the server stores as they are: it checks the hash, never the format.
fn media(seed: u8, len: usize) -> (String, Vec<u8>) {
    let bytes: Vec<u8> = (0..len).map(|i| seed.wrapping_add(i as u8)).collect();
    (format!("{:x}", Sha256::digest(&bytes)), bytes)
}

fn info(mime: &str, size: usize) -> MediaInfo {
    MediaInfo {
        mime: mime.to_string(),
        size: size as u64,
        width: None,
        height: None,
    }
}

fn path(device: &Enrolled, id: &str) -> String {
    format!("/v1/spaces/{}/media/{id}", uuid(device.space_id))
}

async fn start(harness: &Harness, device: &Enrolled, id: &str, info: &MediaInfo) -> Answer<MediaUpload> {
    harness
        .post(format!("{}/upload", path(device, id)))
        .token(&device.token)
        .body(info)
        .send::<MediaUpload>()
        .await
}

async fn append(harness: &Harness, device: &Enrolled, id: &str, offset: usize, bytes: &[u8]) -> Answer<MediaUpload> {
    harness
        .call(Method::PUT, format!("{}/upload?offset={offset}", path(device, id)))
        .token(&device.token)
        .body(&MediaChunk { bytes: bytes.to_vec() })
        .send::<MediaUpload>()
        .await
}

async fn stored(harness: &Harness, device: &Enrolled, id: &str) -> Answer<MediaInfo> {
    harness
        .get(path(device, id))
        .token(&device.token)
        .send::<MediaInfo>()
        .await
}

async fn read(harness: &Harness, device: &Enrolled, id: &str, offset: u64, length: u64) -> Answer<MediaChunk> {
    harness
        .get(format!("{}/bytes?offset={offset}&length={length}", path(device, id)))
        .token(&device.token)
        .send::<MediaChunk>()
        .await
}

fn dir(harness: &Harness, device: &Enrolled) -> PathBuf {
    harness.generation_dir().join("attachments").join(uuid(device.space_id))
}

fn files(harness: &Harness, device: &Enrolled) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir(harness, device)) else {
        return Vec::new();
    };
    let mut names: Vec<String> = entries
        .map(|entry| {
            entry
                .expect("read a directory entry")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    names.sort();
    names
}

fn offset(answer: Answer<MediaUpload>) -> u64 {
    answer.ok().offset
}

#[tokio::test]
async fn an_upload_in_chunks_stores_the_file_for_ranged_reads() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (id, bytes) = media(1, 10);

    assert_eq!(offset(start(&harness, &home, &id, &info("video/webm", 10)).await), 0);
    assert_eq!(offset(append(&harness, &home, &id, 0, &bytes[..4]).await), 4);
    assert_eq!(offset(append(&harness, &home, &id, 4, &bytes[4..8]).await), 8);
    assert_eq!(offset(append(&harness, &home, &id, 8, &bytes[8..]).await), 10);

    assert_eq!(stored(&harness, &home, &id).await.ok(), info("video/webm", 10));
    assert_eq!(read(&harness, &home, &id, 3, 5).await.ok().bytes, bytes[3..8]);
    assert_eq!(
        read(&harness, &home, &id, 8, 100).await.ok().bytes,
        bytes[8..],
        "a read past the end returns the bytes up to it"
    );
    assert_eq!(files(&harness, &home), vec![id.clone()]);
    assert_eq!(
        offset(start(&harness, &home, &id, &info("video/webm", 10)).await),
        10,
        "a stored file answers its size"
    );
}

#[tokio::test]
async fn a_chunk_at_another_offset_writes_nothing_and_answers_the_held_one() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let phone = harness.pair(&home, "Phone").await;
    let (id, bytes) = media(2, 9);
    start(&harness, &home, &id, &info("audio/mpeg", 9)).await.ok();
    append(&harness, &home, &id, 0, &bytes[..3]).await.ok();

    // WHY: the reply to the first chunk was lost, so the device sends it again.
    assert_eq!(offset(append(&harness, &home, &id, 0, &bytes[..3]).await), 3);
    assert_eq!(offset(append(&harness, &home, &id, 6, &bytes[6..]).await), 3);
    // WHY: another device that holds the same file joins the upload under way.
    assert_eq!(offset(start(&harness, &phone, &id, &info("audio/mpeg", 9)).await), 3);
    assert_eq!(offset(append(&harness, &phone, &id, 3, &bytes[3..]).await), 9);

    assert_eq!(read(&harness, &home, &id, 0, 9).await.ok().bytes, bytes);
}

#[tokio::test]
async fn flac_aac_and_audio_webm_upload_as_audio() {
    for (seed, mime) in [(20, "audio/flac"), (21, "audio/aac"), (22, "audio/webm")] {
        let harness = Harness::new();
        let home = harness.create_space("Home").await;
        let (id, bytes) = media(seed, 4);

        start(&harness, &home, &id, &info(mime, 4)).await.ok();
        append(&harness, &home, &id, 0, &bytes).await.ok();

        assert_eq!(stored(&harness, &home, &id).await.ok(), info(mime, 4), "{mime}");
        let (past_cap, _) = media(seed + 10, 4);
        assert_eq!(
            start(&harness, &home, &past_cap, &info(mime, MAX_AUDIO_BYTES + 1))
                .await
                .error(),
            (StatusCode::PAYLOAD_TOO_LARGE, ErrorCode::TooLarge),
            "{mime} is held to the audio cap"
        );
    }
}

#[tokio::test]
async fn an_upload_that_does_not_hash_to_its_id_is_discarded() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (id, _) = media(3, 6);
    let (_, other) = media(4, 6);
    start(&harness, &home, &id, &info("video/mp4", 6)).await.ok();

    let answer = append(&harness, &home, &id, 0, &other).await;

    assert_eq!(answer.error(), (StatusCode::BAD_REQUEST, ErrorCode::BadRequest));
    assert_eq!(
        stored(&harness, &home, &id).await.error(),
        (StatusCode::NOT_FOUND, ErrorCode::NotFound)
    );
    assert_eq!(files(&harness, &home), Vec::<String>::new());
    assert_eq!(offset(start(&harness, &home, &id, &info("video/mp4", 6)).await), 0);
}

#[tokio::test]
async fn an_upload_outside_the_media_rules_is_refused() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (id, bytes) = media(5, 4);
    let bad_request = (StatusCode::BAD_REQUEST, ErrorCode::BadRequest);
    let too_large = (StatusCode::PAYLOAD_TOO_LARGE, ErrorCode::TooLarge);
    let cases = [
        ("a matroska file", info("video/x-matroska", 4), bad_request),
        ("an empty file", info("audio/ogg", 0), bad_request),
        (
            "an image past its cap",
            info("image/png", MAX_IMAGE_BYTES + 1),
            too_large,
        ),
        ("audio past its cap", info("audio/wav", MAX_AUDIO_BYTES + 1), too_large),
        (
            "video past its cap",
            info("video/quicktime", MAX_VIDEO_BYTES + 1),
            too_large,
        ),
    ];
    for (name, info, expected) in cases {
        assert_eq!(start(&harness, &home, &id, &info).await.error(), expected, "{name}");
    }
    assert_eq!(
        append(&harness, &home, &id, 0, &bytes).await.error(),
        (StatusCode::NOT_FOUND, ErrorCode::NotFound),
        "a chunk with no upload under way"
    );

    assert_eq!(
        offset(start(&harness, &home, &id, &info("video/mp4", MAX_VIDEO_BYTES)).await),
        0
    );
    assert_eq!(
        start(&harness, &home, &id, &info("video/mp4", 5)).await.error(),
        bad_request,
        "another size for the upload under way"
    );
    let mut past_size = bytes.clone();
    past_size.push(0);
    let (small, _) = media(6, 4);
    start(&harness, &home, &small, &info("audio/mpeg", 4)).await.ok();
    assert_eq!(
        append(&harness, &home, &small, 0, &past_size).await.error(),
        bad_request,
        "a chunk past the size"
    );
    assert_eq!(
        append(&harness, &home, &id, 0, &vec![0; MAX_MEDIA_CHUNK_BYTES + 1])
            .await
            .error(),
        too_large,
        "a chunk past its cap"
    );
    assert_eq!(
        append(&harness, &home, &id, 0, &[]).await.error(),
        bad_request,
        "an empty chunk"
    );
}

#[tokio::test]
async fn reads_refuse_a_range_outside_the_file() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (id, bytes) = media(7, 4);
    start(&harness, &home, &id, &info("audio/ogg", 4)).await.ok();
    append(&harness, &home, &id, 0, &bytes).await.ok();
    let bad_request = (StatusCode::BAD_REQUEST, ErrorCode::BadRequest);

    assert_eq!(
        read(&harness, &home, &id, 4, 1).await.error(),
        bad_request,
        "an offset at the end"
    );
    assert_eq!(
        read(&harness, &home, &id, 0, 0).await.error(),
        bad_request,
        "an empty range"
    );
    assert_eq!(
        read(&harness, &home, &id, 0, MAX_MEDIA_CHUNK_BYTES as u64 + 1)
            .await
            .error(),
        bad_request,
        "a range past the chunk cap"
    );
    let (missing, _) = media(8, 4);
    assert_eq!(
        read(&harness, &home, &missing, 0, 1).await.error(),
        (StatusCode::NOT_FOUND, ErrorCode::NotFound)
    );
}

// WHY: an older app fetches every attachment through the image route and drops what fails its own check, so the
// route must keep audio, video, and SVG from it (PROTOCOL.md, Media routes).
#[tokio::test]
async fn the_image_routes_stay_raster_images_only() {
    for (seed, mime) in [(9, "audio/mp4"), (13, "image/svg+xml")] {
        let harness = Harness::new();
        let home = harness.create_space("Home").await;
        let (id, bytes) = media(seed, 4);
        start(&harness, &home, &id, &info(mime, 4)).await.ok();
        append(&harness, &home, &id, 0, &bytes).await.ok();
        let attachment = format!("/v1/spaces/{}/attachments/{id}", uuid(home.space_id));

        let fetched = harness
            .get(&attachment)
            .token(&home.token)
            .send::<AttachmentBody>()
            .await;
        let uploaded = harness
            .call(Method::PUT, &attachment)
            .token(&home.token)
            .body(&AttachmentBody {
                mime: mime.to_string(),
                width: None,
                height: None,
                bytes,
            })
            .send::<Empty>()
            .await;

        assert_eq!(stored(&harness, &home, &id).await.ok().mime, mime, "{mime}");
        assert_eq!(fetched.error(), (StatusCode::NOT_FOUND, ErrorCode::NotFound), "{mime}");
        assert_eq!(
            uploaded.error(),
            (StatusCode::BAD_REQUEST, ErrorCode::BadRequest),
            "{mime}"
        );
    }
}

// WHY: an older app takes an image from the image route alone and drops one past that route's cap
// (PROTOCOL.md, Media routes).
#[tokio::test]
async fn the_image_get_serves_an_image_up_to_its_cap_alone() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (at_cap, at_cap_bytes) = media(10, MAX_ATTACHMENT_BYTES);
    let (past_cap, past_cap_bytes) = media(11, MAX_ATTACHMENT_BYTES + 1);
    for (id, bytes) in [(&at_cap, &at_cap_bytes), (&past_cap, &past_cap_bytes)] {
        start(&harness, &home, id, &info("image/png", bytes.len())).await.ok();
        append(&harness, &home, id, 0, bytes).await.ok();
    }
    let fetch = |id: &str| {
        harness
            .get(format!("/v1/spaces/{}/attachments/{id}", uuid(home.space_id)))
            .token(&home.token)
            .send::<AttachmentBody>()
    };

    assert_eq!(fetch(&at_cap).await.ok().bytes, at_cap_bytes);
    assert_eq!(
        fetch(&past_cap).await.error(),
        (StatusCode::NOT_FOUND, ErrorCode::NotFound)
    );
    assert_eq!(
        stored(&harness, &home, &past_cap).await.ok().size,
        past_cap_bytes.len() as u64
    );
    assert_eq!(
        offset(start(&harness, &home, &media(12, 4).0, &info("image/avif", MAX_IMAGE_BYTES)).await),
        0,
        "the media routes take an image up to the image cap"
    );
}

#[tokio::test]
async fn an_upload_resumes_from_what_its_file_holds() {
    let mut harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (id, bytes) = media(10, 8);
    start(&harness, &home, &id, &info("video/webm", 8)).await.ok();
    append(&harness, &home, &id, 0, &bytes[..6]).await.ok();

    harness.reopen();
    harness.server.remove_staged_uploads().expect("staged files go");
    assert_eq!(
        offset(start(&harness, &home, &id, &info("video/webm", 8)).await),
        6,
        "a restart keeps an upload under way"
    );

    let upload = dir(&harness, &home).join(format!(".{id}.upload"));
    OpenOptions::new()
        .write(true)
        .open(&upload)
        .and_then(|file| file.set_len(2))
        .expect("the file is cut short");
    assert_eq!(offset(append(&harness, &home, &id, 6, &bytes[6..]).await), 2);

    std::fs::remove_file(&upload).expect("the file goes");
    assert_eq!(offset(start(&harness, &home, &id, &info("video/webm", 8)).await), 0);
    append(&harness, &home, &id, 0, &bytes).await.ok();
    assert_eq!(read(&harness, &home, &id, 0, 8).await.ok().bytes, bytes);
}

#[tokio::test]
async fn an_upload_with_no_chunk_for_a_day_is_collected() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let (id, bytes) = media(11, 8);
    start(&harness, &home, &id, &info("audio/mpeg", 8)).await.ok();
    append(&harness, &home, &id, 0, &bytes[..4]).await.ok();

    harness.clock.advance(DAY_MS);
    harness.server.collect_garbage().expect("collection runs");
    assert_eq!(
        offset(start(&harness, &home, &id, &info("audio/mpeg", 8)).await),
        4,
        "a day to the ms is kept"
    );

    harness.clock.advance(1);
    harness.server.collect_garbage().expect("collection runs");
    assert_eq!(files(&harness, &home), Vec::<String>::new());
    assert_eq!(offset(start(&harness, &home, &id, &info("audio/mpeg", 8)).await), 0);
}

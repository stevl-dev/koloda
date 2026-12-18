//! Card media kept in files beside the database (`docs/decisions/MEDIA-STORAGE.md`).

use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use koloda::app::db::Database;
use koloda::domain::attachments::{
    AddAttachmentData, SweepAttachmentsData, AUDIO_ATTACHMENT_MAX_BYTES, VIDEO_ATTACHMENT_MAX_BYTES,
};
use koloda::repo::attachments as repo;
use sha2::{Digest, Sha256};

use crate::common::test_db;

const HOUR_MS: i64 = 60 * 60 * 1000;

fn mp3(len: usize) -> Vec<u8> {
    let mut bytes = b"ID3\x04\x00\x00\x00\x00\x00\x00".to_vec();
    bytes.resize(len, 7);
    bytes
}

fn ogg(len: usize) -> Vec<u8> {
    let mut bytes = b"OggS\x00\x02\x00\x00".to_vec();
    bytes.resize(len, 3);
    bytes
}

fn webm(len: usize) -> Vec<u8> {
    let mut bytes = vec![0x1a, 0x45, 0xdf, 0xa3, 0x8b, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84];
    bytes.extend_from_slice(b"webm");
    bytes.extend_from_slice(&[0x18, 0x53, 0x80, 0x67]);
    bytes.resize(len, 5);
    bytes
}

fn png(len: usize) -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
    bytes.resize(len, 0);
    bytes
}

fn data(bytes: Vec<u8>) -> AddAttachmentData {
    AddAttachmentData {
        bytes,
        width: None,
        height: None,
    }
}

fn hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// A file in a folder of its own, removed when the test ends.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Scratch {
        let dir = std::env::temp_dir().join(format!("koloda-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("the scratch folder is made");
        Scratch(dir)
    }

    fn file(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let path = self.0.join(name);
        fs::write(&path, bytes).expect("the scratch file is written");
        path
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        drop(fs::remove_dir_all(&self.0));
    }
}

fn names(dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut names: Vec<String> = entries
        .map(|entry| {
            entry
                .expect("an entry reads")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    names.sort();
    names
}

fn count_bytes_rows(db: &Database) -> i64 {
    db.with_conn(|conn| Ok(conn.query_row("SELECT COUNT(*) FROM attachment_bytes", [], |row| row.get(0))?))
        .expect("count query should succeed")
}

fn age(path: &Path, by: Duration) {
    File::options()
        .write(true)
        .open(path)
        .and_then(|file| file.set_modified(SystemTime::now() - by))
        .expect("the file's time is set");
}

#[test]
fn card_media_bytes_go_to_files_beside_the_database() {
    for (kind, bytes, mime) in [("image", png(48), "image/png"), ("audio", mp3(64), "audio/mpeg")] {
        let scratch = Scratch::new();
        let db = Database::init(scratch.0.join("koloda.db")).expect("the database opens");

        let added = repo::add_attachment(&db, data(bytes.clone())).expect("the attachment is added");

        assert_eq!(db.media_dir(), scratch.0.join("koloda.db.media"), "{kind}");
        assert_eq!(added.id, hex(&bytes), "{kind}");
        assert_eq!((added.mime.as_str(), added.size), (mime, bytes.len() as i64), "{kind}");
        let path = repo::attachment_file_path(&db, &added.id)
            .expect("query")
            .expect("the file is there");
        assert_eq!(path, db.media_dir().join(&added.id), "{kind}");
        assert_eq!(fs::read(&path).expect("the file reads"), bytes, "{kind}");
        assert_eq!(count_bytes_rows(&db), 0, "{kind} has no bytes row");
        assert_eq!(names(db.media_dir()), vec![added.id], "{kind}");
    }
}

#[test]
fn a_file_on_disk_is_added_by_copy() {
    let scratch = Scratch::new();
    let db = test_db();
    let bytes = webm(4096 * 3 + 5);
    let source = scratch.file("clip.webm", &bytes);

    let added = repo::add_attachment_file(&db, &source).expect("video is added");

    assert_eq!(
        (added.id.clone(), added.mime.as_str(), added.size),
        (hex(&bytes), "video/webm", bytes.len() as i64)
    );
    let path = repo::attachment_file_path(&db, &added.id)
        .expect("query")
        .expect("the file is there");
    assert_eq!(fs::read(path).expect("the file reads"), bytes);
    assert!(source.exists(), "the source is copied, not moved");
    assert_eq!(names(db.media_dir()), vec![added.id], "no staged file is left");
}

#[test]
fn an_image_file_on_disk_is_added_by_copy() {
    let scratch = Scratch::new();
    let db = test_db();
    let bytes = png(16);

    let added = repo::add_attachment_file(&db, &scratch.file("a.png", &bytes)).expect("an image is added");

    let path = repo::attachment_file_path(&db, &added.id)
        .expect("query")
        .expect("the file is there");
    assert_eq!(fs::read(path).expect("the file reads"), bytes);
    assert_eq!(count_bytes_rows(&db), 0);
    assert_eq!(names(db.media_dir()), vec![added.id]);
}

#[test]
fn a_file_has_a_path_only_when_a_row_names_it() {
    let db = test_db();
    let dir = db.media_dir().to_path_buf();
    fs::create_dir_all(&dir).expect("the media folder is made");
    let orphan = hex(b"orphan");
    fs::write(dir.join(&orphan), b"orphan").expect("an orphan is written");

    for id in [orphan, "0".repeat(64), "../../etc".to_string()] {
        assert_eq!(
            repo::attachment_file_path(&db, &id).expect("query"),
            None,
            "{id} names no attachment the database holds"
        );
    }
}

#[test]
fn a_re_add_keeps_the_row_and_restores_a_missing_file() {
    let db = test_db();
    let bytes = ogg(32);
    let first = repo::add_attachment(&db, data(bytes.clone())).expect("audio is added");
    let path = db.media_dir().join(&first.id);
    fs::remove_file(&path).expect("the file goes");
    assert_eq!(
        repo::attachment_file_path(&db, &first.id).expect("query"),
        None,
        "a row whose file is missing is unreadable"
    );

    let second = repo::add_attachment(&db, data(bytes.clone())).expect("audio is added again");

    assert_eq!(second.id, first.id);
    assert_eq!(fs::read(&path).expect("the file is back"), bytes);
    assert_eq!(names(db.media_dir()), vec![first.id]);
}

#[test]
fn a_file_past_its_cap_is_refused_before_it_is_read() {
    let scratch = Scratch::new();
    let db = test_db();
    let cases = [
        (
            "audio",
            mp3(16),
            AUDIO_ATTACHMENT_MAX_BYTES,
            "validation.attachments.audio-too-large",
        ),
        (
            "video",
            webm(32),
            VIDEO_ATTACHMENT_MAX_BYTES,
            "validation.attachments.video-too-large",
        ),
    ];
    for (name, head, max_bytes, code) in cases {
        let source = scratch.file(name, &head);
        // WHY: a sparse file past the cap takes no disk, and a read of it would show as a slow test.
        File::options()
            .write(true)
            .open(&source)
            .and_then(|file| file.set_len(max_bytes as u64 + 1))
            .expect("the file grows");

        let error = repo::add_attachment_file(&db, &source).expect_err("a file past its cap is refused");

        assert_eq!(error.code, code, "{name}");
    }
    let error = repo::add_attachment(&db, data(mp3(AUDIO_ATTACHMENT_MAX_BYTES + 1))).expect_err("past the audio cap");
    assert_eq!(error.code, "validation.attachments.audio-too-large");
    let error = repo::add_attachment_file(&db, &scratch.file("text", b"plain text")).expect_err("not card media");
    assert_eq!(error.code, "validation.attachments.format");
    assert_eq!(names(db.media_dir()), Vec::<String>::new());
}

#[test]
fn the_sweep_removes_unreferenced_files_and_orphans_past_its_cutoff() {
    let db = test_db();
    let kept = repo::add_attachment(&db, data(mp3(20))).expect("audio is added");
    let swept = repo::add_attachment(&db, data(ogg(20))).expect("audio is added");
    db.with_conn(|conn| {
        conn.execute("UPDATE attachments SET created_at = 1 WHERE id = ?1", [&swept.id])?;
        Ok(())
    })
    .expect("the storage time is set");
    let dir = db.media_dir().to_path_buf();
    let orphan = dir.join(hex(b"orphan"));
    let fresh_orphan = dir.join(hex(b"fresh"));
    let staged = dir.join(".0192-left.part");
    for path in [&orphan, &fresh_orphan, &staged] {
        fs::write(path, b"left").expect("a left file is written");
    }
    age(&orphan, Duration::from_secs(2 * 60 * 60));
    age(&staged, Duration::from_secs(2 * 60 * 60));
    let now_ms = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .expect("the clock is past 1970")
        .as_millis() as i64;

    repo::sweep_attachments(
        &db,
        SweepAttachmentsData {
            created_before: now_ms - HOUR_MS,
        },
    )
    .expect("the sweep runs");

    assert_eq!(repo::get_attachment(&db, &swept.id).expect("query"), None);
    let mut expected = vec![kept.id, hex(b"fresh")];
    expected.sort();
    assert_eq!(
        names(&dir),
        expected,
        "a kept row's file and an orphan within the cutoff stay"
    );
}

#[test]
fn the_sweep_keeps_a_download_while_its_fetch_is_queued() {
    let db = test_db();
    let (queued, dropped) = (hex(b"queued"), hex(b"dropped"));
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO sync_attachment_queue (id, direction, attempts, next_attempt_at) VALUES (?1, 'fetch', 0, 0)",
            [&queued],
        )?;
        Ok(())
    })
    .expect("the fetch is queued");
    let dir = db.media_dir().to_path_buf();
    fs::create_dir_all(&dir).expect("the media folder is made");
    for id in [&queued, &dropped] {
        let part = dir.join(format!(".{id}.part"));
        fs::write(&part, b"a run").expect("a download is written");
        age(&part, Duration::from_secs(2 * 60 * 60));
    }
    let now_ms = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .expect("the clock is past 1970")
        .as_millis() as i64;

    repo::sweep_attachments(
        &db,
        SweepAttachmentsData {
            created_before: now_ms - HOUR_MS,
        },
    )
    .expect("the sweep runs");

    assert_eq!(
        names(&dir),
        vec![format!(".{queued}.part")],
        "a download past the cutoff stays while its fetch is queued, and goes once it is not"
    );
}

#[test]
fn an_in_memory_database_takes_its_media_folder_with_it() {
    let db = test_db();
    repo::add_attachment(&db, data(mp3(20))).expect("audio is added");
    let dir = db.media_dir().to_path_buf();
    assert!(dir.is_dir());

    let clone = db.clone();
    drop(db);
    assert!(dir.is_dir(), "a clone keeps the folder");
    drop(clone);

    assert!(!dir.exists());
}

//! Attachment transfers: uploads the server asked for in push outcomes, and fetches of attachments that remote entries
//! link (`crates/koloda-sync-proto/PROTOCOL.md` §Attachments). Every kind is a file in the media folder; audio, video,
//! and images past the image route's cap move through it by runs.
//!
//! The queue pins nothing: the startup sweep still removes an attachment no entry links, and its upload then drops.

use std::num::NonZeroU32;

use koloda_sync_proto::transport::ATTACHMENT_MIMES;
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::domain::attachments::{
    card_media_size_error, sniff_card_media_mime, AddAttachmentData, Attachment, ATTACHMENT_MAX_BYTES,
};
use crate::repo::attachment_bytes::{self, Staged};
use crate::repo::attachments::{insert_attachment, select_attachment};

use super::protocol_error;

const FIRST_RETRY_MS: i64 = 60 * 1000;
const LAST_RETRY_MS: i64 = 6 * 60 * 60 * 1000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Direction {
    Upload,
    Fetch,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Transfer {
    pub id: String,
    pub direction: Direction,
}

impl Direction {
    fn as_sql(self) -> &'static str {
        match self {
            Direction::Upload => "upload",
            Direction::Fetch => "fetch",
        }
    }
}

/// Queues a fetch of each linked id this device holds no attachment for.
pub(super) fn queue_fetches(conn: &Connection, ids: &[String]) -> Result<(), AppError> {
    for id in ids {
        conn.execute(
            r#"
            INSERT OR IGNORE INTO sync_attachment_queue (id, direction, attempts, next_attempt_at)
            SELECT ?1, 'fetch', 0, 0 WHERE NOT EXISTS (SELECT 1 FROM attachments WHERE id = ?1)
            "#,
            params![id],
        )?;
    }
    Ok(())
}

/// Queues an upload of each id the server lacks that this device still holds; one it lacks is someone else's to send.
pub(super) fn queue_uploads(conn: &Connection, ids: &[String]) -> Result<(), AppError> {
    for id in ids {
        conn.execute(
            r#"
            INSERT OR IGNORE INTO sync_attachment_queue (id, direction, attempts, next_attempt_at)
            SELECT ?1, 'upload', 0, 0 WHERE EXISTS (SELECT 1 FROM attachments WHERE id = ?1)
            "#,
            params![id],
        )?;
    }
    Ok(())
}

/// Queues an upload of each id the server's missing list names that this device holds, as a push outcome would.
pub fn queue_missing_uploads(db: &Database, ids: &[String]) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_ADD, || db.with_transaction(|tx| queue_uploads(tx, ids)))
}

/// Ends the one check of the images the server lacks.
pub fn finish_attachment_check(db: &Database) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            conn.execute("UPDATE sync_state SET is_checking_attachments = 0 WHERE id = 1", [])?;
            Ok(())
        })
    })
}

/// Which queued fetches of one kind may run; uploads always may. The device's download policies decide
/// (`crates/koloda-sync-proto/PROTOCOL.md` §Download).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fetches<'a> {
    All,
    Only(&'a [String]),
}

/// Which queued fetches may run, by kind: images under one policy, audio and video under the other. A fetch whose
/// kind is not known yet may run under either, so it can learn its kind.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FetchPolicies<'a> {
    pub images: Fetches<'a>,
    pub media: Fetches<'a>,
}

impl<'a> From<Fetches<'a>> for FetchPolicies<'a> {
    fn from(fetches: Fetches<'a>) -> FetchPolicies<'a> {
        FetchPolicies {
            images: fetches,
            media: fetches,
        }
    }
}

impl Fetches<'_> {
    /// The ids as the JSON array `json_each` reads, or NULL for every fetch.
    fn to_sql(self) -> Result<Option<String>, AppError> {
        match self {
            Fetches::All => Ok(None),
            Fetches::Only(ids) => Ok(Some(serde_json::to_string(ids).map_err(protocol_error)?)),
        }
    }
}

// INVARIANT: one page of due transfers after a `(next_attempt_at, direction, id)` key, in the order of
// `sync_attachment_queue_due_idx`, so each page searches the index instead of scanning and sorting the queue.
// WHY: `?6` and `?7` filter fetches in SQL, so held fetches never fill a page that a due upload should have had.
pub(super) const DUE_PAGE: &str = r#"
    SELECT id, direction, attempts, next_attempt_at FROM sync_attachment_queue
    WHERE next_attempt_at <= ?1 AND (next_attempt_at, direction, id) > (?2, ?3, ?4)
    AND (direction = 'upload'
        OR ((mime IS NULL OR mime LIKE 'image/%') AND (?6 IS NULL OR id IN (SELECT value FROM json_each(?6))))
        OR ((mime IS NULL OR mime NOT LIKE 'image/%') AND (?7 IS NULL OR id IN (SELECT value FROM json_each(?7)))))
    ORDER BY next_attempt_at, direction, id
    LIMIT ?5
"#;

/// Up to `limit` transfers due at `now` that `fetches` lets run, oldest first. A fetch whose attachment arrived
/// meanwhile is dropped instead of listed, and so is a retry that no local entry links any more.
pub fn due_transfers<'a>(
    db: &Database,
    now: i64,
    limit: usize,
    fetches: impl Into<FetchPolicies<'a>>,
) -> Result<Vec<Transfer>, AppError> {
    let fetches = fetches.into();
    let (images, media) = (fetches.images.to_sql()?, fetches.media.to_sql()?);
    throw_known_error(error_codes::DB_GET, || {
        db.with_transaction(|tx| {
            let page_size = i64::try_from(limit).map_err(protocol_error)?;
            let mut statement = tx.prepare(DUE_PAGE)?;
            let mut due = Vec::new();
            // WHY: below every key, so the first page starts at the oldest due row.
            let mut after = (i64::MIN, String::new(), String::new());
            while due.len() < limit {
                let page = statement
                    .query_map(
                        params![now, after.0, after.1, after.2, page_size, images, media],
                        |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, u32>(2)?,
                                row.get::<_, i64>(3)?,
                            ))
                        },
                    )?
                    .collect::<Result<Vec<_>, _>>()?;
                let is_last_page = page.len() < limit;
                for (id, direction_text, attempts, next_attempt_at) in page {
                    if due.len() == limit {
                        break;
                    }
                    let direction = match direction_text.as_str() {
                        "upload" => Direction::Upload,
                        "fetch" => Direction::Fetch,
                        other => return Err(protocol_error(format!("unknown transfer direction {other}"))),
                    };
                    after = (next_attempt_at, direction_text, id.clone());
                    if direction == Direction::Fetch && !is_wanted(tx, &id, attempts)? {
                        finish(tx, &id, direction)?;
                        continue;
                    }
                    due.push(Transfer { id, direction });
                }
                if is_last_page {
                    break;
                }
            }
            Ok(due)
        })
    })
}

/// When the earliest queued transfer that waits on time and that `fetches` lets run is due, which may be past; `None`
/// when none is queued. An upload that waits for room is left out: it goes once a device record shows room
/// (`release_deferred_uploads`).
pub fn next_transfer_due<'a>(db: &Database, fetches: impl Into<FetchPolicies<'a>>) -> Result<Option<i64>, AppError> {
    let fetches = fetches.into();
    let (images, media) = (fetches.images.to_sql()?, fetches.media.to_sql()?);
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            // INVARIANT: in the order of `sync_attachment_queue_due_idx`, so the read walks the index and stops at the
            // first row that does not wait for room.
            Ok(conn
                .query_row(
                    r#"
                    SELECT next_attempt_at FROM sync_attachment_queue WHERE is_waiting_for_room = 0
                    AND (direction = 'upload'
                        OR ((mime IS NULL OR mime LIKE 'image/%')
                            AND (?1 IS NULL OR id IN (SELECT value FROM json_each(?1))))
                        OR ((mime IS NULL OR mime NOT LIKE 'image/%')
                            AND (?2 IS NULL OR id IN (SELECT value FROM json_each(?2)))))
                    ORDER BY next_attempt_at, direction, id
                    LIMIT 1
                    "#,
                    params![images, media],
                    |row| row.get(0),
                )
                .optional()?)
        })
    })
}

/// What a queued upload sends: the bytes of an image the image route takes, up to its cap, in one body, or any other
/// file in chunks (`upload_chunk`).
#[derive(Debug)]
pub enum UploadSource {
    Image(Attachment, Vec<u8>),
    Media(Attachment),
}

/// What to send for a queued upload, or `None` once the attachment or its file is gone, which drops the upload.
pub fn upload_source(db: &Database, id: &str) -> Result<Option<UploadSource>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_transaction(|tx| {
            let source = match select_attachment(tx, id)? {
                Some(attachment)
                    if ATTACHMENT_MIMES.contains(&attachment.mime.as_str())
                        && attachment.size <= ATTACHMENT_MAX_BYTES as i64 =>
                {
                    let size = usize::try_from(attachment.size).map_err(protocol_error)?;
                    attachment_bytes::read_range(db.media_dir(), id, 0, size)?
                        .map(|bytes| UploadSource::Image(attachment, bytes))
                }
                Some(attachment) => {
                    attachment_bytes::file_path(db.media_dir(), id).map(|_| UploadSource::Media(attachment))
                }
                None => None,
            };
            if source.is_none() {
                finish(tx, id, Direction::Upload)?;
            }
            Ok(source)
        })
    })
}

/// Up to `length` bytes from `offset` of a queued upload's file, fewer at its end; `None` once the
/// file is gone, which drops the upload.
pub fn upload_chunk(db: &Database, id: &str, offset: u64, length: usize) -> Result<Option<Vec<u8>>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        let bytes = attachment_bytes::read_range(db.media_dir(), id, offset, length)?;
        if bytes.is_none() {
            db.with_conn(|conn| finish(conn, id, Direction::Upload))?;
        }
        Ok(bytes)
    })
}

/// Drops a queued transfer: it went through, or the server refused it for good.
pub fn finish_transfer(db: &Database, transfer: &Transfer) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_DELETE, || {
        db.with_conn(|conn| finish(conn, &transfer.id, transfer.direction))
    })
}

/// Stores fetched image bytes and drops the fetch, in one transaction. Bytes that do not hash to `id`, or that an
/// image add would refuse, are not stored; the fetch drops all the same and the call returns `false`.
pub fn store_fetched(db: &Database, id: &str, data: &AddAttachmentData) -> Result<bool, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        let mime = match data.validate() {
            Ok(mime) if format!("{:x}", Sha256::digest(&data.bytes)) == id => Some(mime),
            _ => None,
        };
        // WHY: the bytes are written to disk before the transaction, as a local add writes them.
        let staged = mime
            .map(|_| attachment_bytes::stage_bytes(db.media_dir(), &data.bytes))
            .transpose()?;
        db.with_transaction(|tx| {
            if let (Some(mime), Some(staged)) = (mime, &staged) {
                insert_attachment(tx, db.media_dir(), mime, staged, data.width, data.height)?;
            }
            finish(tx, id, Direction::Fetch)?;
            Ok(mime.is_some())
        })
    })
}

/// The mime and size the media route reported for a queued fetch, once a fetch asked it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FetchKind {
    pub mime: String,
    pub size: u64,
}

/// What a queued fetch learned of its attachment, or `None` before the media route answered for it.
pub fn fetch_kind(db: &Database, id: &str) -> Result<Option<FetchKind>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let kind = conn
                .query_row(
                    "SELECT mime, size FROM sync_attachment_queue WHERE id = ?1 AND direction = 'fetch'",
                    params![id],
                    |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, Option<i64>>(1)?)),
                )
                .optional()?;
            Ok(match kind {
                Some((Some(mime), Some(size))) => Some(FetchKind {
                    mime,
                    size: u64::try_from(size).map_err(protocol_error)?,
                }),
                _ => None,
            })
        })
    })
}

/// Records the mime and size the media route reported for a queued fetch.
pub fn record_fetch_kind(db: &Database, id: &str, kind: &FetchKind) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            conn.execute(
                "UPDATE sync_attachment_queue SET mime = ?2, size = ?3 WHERE id = ?1 AND direction = 'fetch'",
                params![id, kind.mime, i64::try_from(kind.size).map_err(protocol_error)?],
            )?;
            Ok(())
        })
    })
}

/// How many bytes of a download by runs this device holds, from the start.
pub fn fetched_len(db: &Database, id: &str) -> Result<u64, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        attachment_bytes::download_len(db.media_dir(), id)
    })
}

/// Writes a run of a download at `offset`.
pub fn store_fetched_run(db: &Database, id: &str, offset: u64, bytes: &[u8]) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        attachment_bytes::write_download(db.media_dir(), id, offset, bytes)
    })
}

/// Stores a finished download by runs and drops the fetch. A file that does not hash to `id`, or that a local
/// add would refuse, is removed and not stored; the fetch drops all the same and the call returns `false`.
pub fn store_fetched_file(
    db: &Database,
    id: &str,
    width: Option<NonZeroU32>,
    height: Option<NonZeroU32>,
) -> Result<bool, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        let staged = attachment_bytes::stage_download(db.media_dir(), id)?;
        let mime = match &staged {
            Some(staged) if staged.id == id => validate_staged(staged)?,
            _ => None,
        };
        db.with_transaction(|tx| {
            if let (Some(staged), Some(mime)) = (&staged, mime) {
                insert_attachment(tx, db.media_dir(), mime, staged, width, height)?;
            }
            finish(tx, id, Direction::Fetch)?;
            Ok(mime.is_some())
        })
    })
}

/// The mime of a staged download that passes a local add's checks.
fn validate_staged(staged: &Staged) -> Result<Option<&'static str>, AppError> {
    let mime = sniff_card_media_mime(&staged.head()?);
    Ok(mime.filter(|mime| card_media_size_error(mime, staged.size).is_none()))
}

/// Drops a queued fetch and the download it started.
pub fn drop_fetch(db: &Database, transfer: &Transfer) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_DELETE, || {
        attachment_bytes::remove_download(db.media_dir(), &transfer.id)?;
        db.with_conn(|conn| finish(conn, &transfer.id, transfer.direction))
    })
}

/// Schedules the next attempt of a transfer the server could not serve yet, or failed on: 1 minute, doubling up to 6
/// hours.
pub fn defer_transfer(db: &Database, transfer: &Transfer, now: i64) -> Result<(), AppError> {
    defer(db, transfer, now, false)
}

/// Schedules the next attempt of an upload the space had no room for, as `defer_transfer` does; it goes at once when
/// `release_deferred_uploads` finds room.
pub fn defer_for_room(db: &Database, transfer: &Transfer, now: i64) -> Result<(), AppError> {
    defer(db, transfer, now, true)
}

fn defer(db: &Database, transfer: &Transfer, now: i64, is_waiting_for_room: bool) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let direction = transfer.direction.as_sql();
            let attempts: u32 = tx.query_row(
                "SELECT attempts FROM sync_attachment_queue WHERE id = ?1 AND direction = ?2",
                params![transfer.id, direction],
                |row| row.get(0),
            )?;
            let delay = 2_i64
                .checked_pow(attempts)
                .and_then(|factor| FIRST_RETRY_MS.checked_mul(factor))
                .map_or(LAST_RETRY_MS, |delay| delay.min(LAST_RETRY_MS));
            tx.execute(
                r#"
                UPDATE sync_attachment_queue
                SET attempts = attempts + 1, next_attempt_at = ?3, is_waiting_for_room = ?4
                WHERE id = ?1 AND direction = ?2
                "#,
                params![transfer.id, direction, now + delay, is_waiting_for_room],
            )?;
            Ok(())
        })
    })
}

/// Makes the next `defer_transfer` of this transfer wait the first step again.
pub fn restart_backoff(db: &Database, transfer: &Transfer) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            conn.execute(
                "UPDATE sync_attachment_queue SET attempts = 0 WHERE id = ?1 AND direction = ?2",
                params![transfer.id, transfer.direction.as_sql()],
            )?;
            Ok(())
        })
    })
}

/// Makes every upload that waits for room due at once, with its backoff reset, once the space has room again.
///
/// WHY: an upload the server failed on keeps its backoff, and fetches wait for another device's upload.
pub fn release_deferred_uploads(db: &Database) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            conn.execute(
                r#"
                UPDATE sync_attachment_queue SET attempts = 0, next_attempt_at = 0, is_waiting_for_room = 0
                WHERE direction = 'upload' AND is_waiting_for_room = 1
                "#,
                [],
            )?;
            Ok(())
        })
    })
}

/// Makes every fetch that waits due at once, with its backoff reset, after a device stored an image; returns how many.
///
/// WHY: the nudge does not say which image went up, so every waiting fetch tries once more. Each runs as a first
/// attempt, so it skips the check that an entry still links it, and one whose entry went meanwhile costs one
/// download that the startup sweep removes, as a first attempt's does.
pub fn release_waiting_fetches(db: &Database) -> Result<usize, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            Ok(conn.execute(
                r#"
                UPDATE sync_attachment_queue SET attempts = 0, next_attempt_at = 0
                WHERE direction = 'fetch' AND attempts > 0
                "#,
                [],
            )?)
        })
    })
}

/// Queued uploads and fetches, for the host's status.
pub fn transfer_counts(db: &Database) -> Result<(usize, usize), AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            Ok(conn.query_row(
                r#"
                SELECT coalesce(SUM(direction = 'upload'), 0), coalesce(SUM(direction = 'fetch'), 0)
                FROM sync_attachment_queue
                "#,
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?)
        })
    })
}

fn is_wanted(conn: &Connection, id: &str, attempts: u32) -> Result<bool, AppError> {
    let is_held: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM attachments WHERE id = ?1)",
        params![id],
        |row| row.get(0),
    )?;
    // WHY: a substring match finds every entry that links the id, as the startup sweep does, but it scans every entry.
    // A first attempt follows the apply that queued it, so only a retry, which may be hours old, pays for the scan.
    // A fetch whose entry went before its first attempt costs one download, which the sweep later removes.
    if is_held || attempts == 0 {
        return Ok(!is_held);
    }
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM entries WHERE instr(entries.content, 'attachment:' || ?1) > 0)",
        params![id],
        |row| row.get(0),
    )?)
}

fn finish(conn: &Connection, id: &str, direction: Direction) -> Result<(), AppError> {
    conn.execute(
        "DELETE FROM sync_attachment_queue WHERE id = ?1 AND direction = ?2",
        params![id, direction.as_sql()],
    )?;
    Ok(())
}

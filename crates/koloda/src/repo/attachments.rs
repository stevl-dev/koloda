//! Attachment SQL — mirrors `@koloda/db-sqlite` `lib/attachments.ts`, which stores images only, in its database.
//!
//! Validation lives in `domain/attachments`. Bytes go through `repo::attachment_bytes` only: every kind is a file in
//! the media folder here.

use std::collections::HashSet;
use std::fs;
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::get_current_timestamp;
use crate::domain::attachments::{
    card_media_size_error, sniff_card_media_mime, AddAttachmentData, Attachment, SweepAttachmentsData,
    VIDEO_ATTACHMENT_MAX_BYTES,
};
use crate::repo::attachment_bytes::{self, Staged};

const ATTACHMENT_REF_PREFIX: &str = "attachment:";
const ATTACHMENT_ID_LEN: usize = 64;

pub(crate) fn get_attachment_row(row: &Row) -> Result<Attachment, rusqlite::Error> {
    Ok(Attachment {
        id: row.get(0)?,
        mime: row.get(1)?,
        size: row.get(2)?,
        width: row.get(3)?,
        height: row.get(4)?,
        created_at: row.get(5)?,
    })
}

pub(crate) fn select_attachment(conn: &Connection, id: &str) -> Result<Option<Attachment>, AppError> {
    conn.query_row(
        "SELECT id, mime, size, width, height, created_at FROM attachments WHERE id = ?1",
        params![id],
        get_attachment_row,
    )
    .optional()
    .map_err(AppError::from)
}

pub fn add_attachment(db: &Database, data: AddAttachmentData) -> Result<Attachment, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        let mime = data.validate_card_media()?;
        // WHY: the bytes are written to disk before the transaction, so a large file does not hold the database lock
        // while it is written.
        let staged = attachment_bytes::stage_bytes(db.media_dir(), &data.bytes)?;
        insert_and_select(db, mime, &staged, (data.width, data.height))
    })
}

/// Adds an image from bytes under the card image rules, as the host's `add_attachment` command does. Audio and video
/// come in by path (`add_attachment_file`), so an image embedded from a link stays an image.
pub fn add_image_attachment(db: &Database, data: AddAttachmentData) -> Result<Attachment, AppError> {
    data.validate_card_image()?;
    add_attachment(db, data)
}

/// Adds a card media file from disk. It is copied without reading it into memory, and the cap is checked against the
/// file's size before any copy.
pub fn add_attachment_file(db: &Database, path: &Path) -> Result<Attachment, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        let mime = sniff_card_media_mime(&attachment_bytes::file_head(path)?).ok_or_else(format_error)?;
        check_size(mime, fs::metadata(path)?.len())?;
        // WHY: the file may change after the check, so the copy is checked again: it reads no more than the largest
        // cap and one byte, and its format and size are checked from the copy itself.
        let staged = attachment_bytes::stage_file(db.media_dir(), path, VIDEO_ATTACHMENT_MAX_BYTES as u64)?;
        if sniff_card_media_mime(&staged.head()?) != Some(mime) {
            return Err(format_error());
        }
        check_size(mime, staged.size)?;
        insert_and_select(db, mime, &staged, (None, None))
    })
}

fn format_error() -> AppError {
    AppError::new(error_codes::VALIDATION_ATTACHMENTS_FORMAT, None)
}

fn check_size(mime: &str, size: u64) -> Result<(), AppError> {
    match card_media_size_error(mime, size) {
        Some(code) => Err(AppError::new(code, None)),
        None => Ok(()),
    }
}

fn insert_and_select(
    db: &Database,
    mime: &str,
    staged: &Staged,
    (width, height): (Option<NonZeroU32>, Option<NonZeroU32>),
) -> Result<Attachment, AppError> {
    db.with_transaction(|tx| {
        insert_attachment(tx, db.media_dir(), mime, staged, width, height)?;
        select_attachment(tx, &staged.id)?
            .ok_or_else(|| AppError::new(error_codes::UNKNOWN, Some("no row returned".to_string())))
    })
}

/// Inserts validated staged bytes under their id, the SHA-256 the staging computed. Sync stores fetched bytes
/// through it too, so every attachment row is written one way.
pub(crate) fn insert_attachment(
    conn: &Connection,
    media_dir: &Path,
    mime: &str,
    staged: &Staged,
    width: Option<NonZeroU32>,
    height: Option<NonZeroU32>,
) -> Result<(), AppError> {
    let now = get_current_timestamp()?;
    let id = &staged.id;
    let size = staged.size;
    let inserted = conn.execute(
        r#"
        INSERT INTO attachments (id, mime, size, width, height, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT (id) DO NOTHING
        "#,
        params![
            id,
            mime,
            size as i64,
            width.map(|width| width.get()),
            height.map(|height| height.get()),
            now
        ],
    )?;
    // WHY: a staged file is placed even on a re-add: the bytes are the same, and it restores a file that went
    // missing, as when the database was copied without its media folder.
    attachment_bytes::place(media_dir, staged)?;
    // WHY: a re-add of the same bytes keeps the first row's metadata. Its storage time moves forward, never back, so
    // the sweep's grace counts from this insertion. Twin: `addAttachment` in `libs/db-sqlite/src/lib/attachments.ts`.
    if inserted == 0 {
        conn.execute(
            "UPDATE attachments SET created_at = MAX(created_at, ?1) WHERE id = ?2",
            params![now, id],
        )?;
    }
    Ok(())
}

pub fn get_attachment(db: &Database, id: &str) -> Result<Option<Attachment>, AppError> {
    throw_known_error(error_codes::DB_GET, || db.with_conn(|conn| select_attachment(conn, id)))
}

/// The stored rows among `ids`, in no set order; an id with no row is left out. Twin of `getAttachments` in
/// `libs/db-sqlite/src/lib/attachments.ts`.
pub fn get_attachments(db: &Database, ids: &[String]) -> Result<Vec<Attachment>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let ids =
                serde_json::to_string(ids).map_err(|e| AppError::new(error_codes::UNKNOWN, Some(e.to_string())))?;
            let mut stmt = conn.prepare(
                "SELECT id, mime, size, width, height, created_at FROM attachments
                 WHERE id IN (SELECT value FROM json_each(?1))",
            )?;
            let rows = stmt
                .query_map(params![ids], get_attachment_row)?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    })
}

pub fn sweep_attachments(db: &Database, data: SweepAttachmentsData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_DELETE, || {
        db.with_conn(|conn| {
            // WHY: a device that is downloading its space holds only some of the entries, so the one that links a file
            // may still be on its way. The next app start sweeps.
            let is_bootstrapping: bool = conn.query_row(
                "SELECT EXISTS (SELECT 1 FROM sync_state WHERE id = 1 AND is_bootstrapping = 1)",
                [],
                |row| row.get(0),
            )?;
            if is_bootstrapping {
                return Ok(());
            }
            let tx = conn.unchecked_transaction()?;
            let unreferenced = delete_unreferenced(&tx, data.created_before)?;
            tx.commit()?;
            // INVARIANT: files go after the rows' commit and under the same lock, so no add places a file between.
            // A file left by a failure is an orphan the next sweep removes.
            attachment_bytes::remove_files(db.media_dir(), &unreferenced)?;
            attachment_bytes::sweep_orphans(conn, db.media_dir(), data.created_before)
        })
    })
}

fn delete_unreferenced(tx: &Connection, created_before: i64) -> Result<HashSet<String>, AppError> {
    let mut stmt = tx.prepare("SELECT id FROM attachments WHERE created_at < ?1")?;
    let mut unreferenced = stmt
        .query_map(params![created_before], |row| row.get::<_, String>(0))?
        .collect::<Result<HashSet<_>, _>>()?;
    if unreferenced.is_empty() {
        return Ok(unreferenced);
    }

    // WHY: one pass over the entries, not a scan per attachment, which grew as entries × attachments
    // on the launch path. A hex id cannot be hidden by JSON escaping, so the text after each
    // `attachment:` in the stored content is every ref, without parsing it.
    let mut stmt = tx.prepare("SELECT content FROM entries")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let content: String = row.get(0)?;
        for (start, _) in content.match_indices(ATTACHMENT_REF_PREFIX) {
            let id_start = start + ATTACHMENT_REF_PREFIX.len();
            if let Some(id) = content.get(id_start..id_start + ATTACHMENT_ID_LEN) {
                unreferenced.remove(id);
            }
        }
        if unreferenced.is_empty() {
            return Ok(unreferenced);
        }
    }

    // INVARIANT: the caller removes the files once this transaction commits.
    let mut stmt = tx.prepare("DELETE FROM attachments WHERE id = ?1")?;
    for id in &unreferenced {
        stmt.execute(params![id])?;
    }
    Ok(unreferenced)
}

/// The stored file of an attachment, or `None` for a missing row or a missing file.
pub fn attachment_file_path(db: &Database, id: &str) -> Result<Option<PathBuf>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let attachment = select_attachment(conn, id)?;
            Ok(attachment.and_then(|_| attachment_bytes::file_path(db.media_dir(), id)))
        })
    })
}

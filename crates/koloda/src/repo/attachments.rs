//! Attachment SQL — mirrors `@koloda/db-sqlite` `lib/attachments.ts`, which stores images only.
//!
//! Validation lives in `domain/attachments`. Bytes go through `repo::attachment_bytes` only.

use std::collections::HashSet;
use std::fs;
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension, Row};
use sha2::{Digest, Sha256};

use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::get_current_timestamp;
use crate::domain::attachments::{
    attachment_kind, card_media_size_error, sniff_card_media_mime, AddAttachmentData, Attachment, AttachmentKind,
    SweepAttachmentsData, VIDEO_ATTACHMENT_MAX_BYTES,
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
        if attachment_kind(mime) == AttachmentKind::Image {
            // INVARIANT: the id is the lowercase hex SHA-256 of the bytes, so equal bytes share one row.
            let id = format!("{:x}", Sha256::digest(&data.bytes));
            let bytes = AttachmentBytes::Inline(&data.bytes);
            return insert_and_select(db, &id, mime, bytes, (data.width, data.height));
        }
        // WHY: audio and video are written to disk before the transaction, so a large file does not hold the
        // database lock while it is written.
        let staged = attachment_bytes::stage_bytes(db.media_dir(), &data.bytes)?;
        insert_and_select(
            db,
            &staged.id.clone(),
            mime,
            AttachmentBytes::Staged(&staged),
            (data.width, data.height),
        )
    })
}

/// Adds an image from bytes under the image rules alone, as the host's `add_attachment` command does on every host:
/// twin of `addAttachment` in `libs/db-sqlite/src/lib/attachments.ts`. Audio and video come in by path
/// (`add_attachment_file`), so an image embedded from a link stays an image.
pub fn add_image_attachment(db: &Database, data: AddAttachmentData) -> Result<Attachment, AppError> {
    data.validate()?;
    add_attachment(db, data)
}

/// Adds a card media file from disk. Audio and video are copied without reading them into memory, and the cap is
/// checked against the file's size before any copy.
pub fn add_attachment_file(db: &Database, path: &Path) -> Result<Attachment, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        let mime = sniff_card_media_mime(&attachment_bytes::file_head(path)?).ok_or_else(format_error)?;
        check_size(mime, fs::metadata(path)?.len())?;
        if attachment_kind(mime) == AttachmentKind::Image {
            let bytes = fs::read(path)?;
            return add_attachment(
                db,
                AddAttachmentData {
                    bytes,
                    width: None,
                    height: None,
                },
            );
        }
        // WHY: the file may change after the check, so the copy is checked again: it reads no more than the largest
        // cap and one byte, and its format and size are checked from the copy itself.
        let staged = attachment_bytes::stage_file(db.media_dir(), path, VIDEO_ATTACHMENT_MAX_BYTES as u64)?;
        if sniff_card_media_mime(&staged.head()?) != Some(mime) {
            return Err(format_error());
        }
        check_size(mime, staged.size)?;
        insert_and_select(
            db,
            &staged.id.clone(),
            mime,
            AttachmentBytes::Staged(&staged),
            (None, None),
        )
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
    id: &str,
    mime: &str,
    bytes: AttachmentBytes<'_>,
    (width, height): (Option<NonZeroU32>, Option<NonZeroU32>),
) -> Result<Attachment, AppError> {
    db.with_transaction(|tx| {
        insert_attachment(tx, db.media_dir(), id, mime, bytes, width, height)?;
        select_attachment(tx, id)?
            .ok_or_else(|| AppError::new(error_codes::UNKNOWN, Some("no row returned".to_string())))
    })
}

/// Where an attachment's bytes come from: in memory for an image, or staged on disk for audio and video.
pub(crate) enum AttachmentBytes<'a> {
    Inline(&'a [u8]),
    Staged(&'a Staged),
}

/// Inserts validated bytes under `id`, which the caller has checked is their SHA-256. Sync stores fetched bytes
/// through it too, so every attachment row is written one way.
pub(crate) fn insert_attachment(
    conn: &Connection,
    media_dir: &Path,
    id: &str,
    mime: &str,
    bytes: AttachmentBytes<'_>,
    width: Option<NonZeroU32>,
    height: Option<NonZeroU32>,
) -> Result<(), AppError> {
    let now = get_current_timestamp()?;
    let size = match bytes {
        AttachmentBytes::Inline(bytes) => bytes.len() as u64,
        AttachmentBytes::Staged(staged) => staged.size,
    };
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
    if let AttachmentBytes::Staged(staged) = bytes {
        attachment_bytes::place(media_dir, staged)?;
    }
    // WHY: a re-add of the same bytes keeps the first row's metadata and bytes. Its storage time moves forward,
    // never back, so the sweep's grace counts from this insertion. Twin: `addAttachment` in
    // `libs/db-sqlite/src/lib/attachments.ts`.
    if inserted > 0 {
        if let AttachmentBytes::Inline(bytes) = bytes {
            attachment_bytes::put(conn, id, bytes)?;
        }
    } else {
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

    // WHY: one pass over the cards, not a scan per attachment, which grew as cards × attachments
    // on the launch path. A hex id cannot be hidden by JSON escaping, so the text after each
    // `attachment:` in the stored content is every ref, without parsing it.
    let mut stmt = tx.prepare("SELECT content FROM cards")?;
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

    // WHY: image bytes go through the foreign-key cascade; the caller removes audio and video files.
    let mut stmt = tx.prepare("DELETE FROM attachments WHERE id = ?1")?;
    for id in &unreferenced {
        stmt.execute(params![id])?;
    }
    Ok(unreferenced)
}

/// The stored file of an audio or video attachment, or `None` for an image, a missing row, or a missing file.
pub fn attachment_file_path(db: &Database, id: &str) -> Result<Option<PathBuf>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let attachment = select_attachment(conn, id)?;
            Ok(attachment
                .filter(|attachment| attachment_kind(&attachment.mime) != AttachmentKind::Image)
                .and_then(|_| attachment_bytes::file_path(db.media_dir(), id)))
        })
    })
}

/// An image's bytes; `None` for audio and video, which live in files (`attachment_file_path`).
pub fn get_attachment_bytes(db: &Database, id: &str) -> Result<Option<Vec<u8>>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| attachment_bytes::get(conn, id))
    })
}

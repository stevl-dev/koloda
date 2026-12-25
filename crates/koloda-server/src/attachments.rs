//! Attachment bytes by content address (`PROTOCOL.md` §Attachments): files under the generation, metadata in the
//! space database.
//!
//! INVARIANT: the server checks the SHA-256 of the bytes against the id and never sniffs them, so ciphertext can
//! replace them later.

use std::fs::{self, File};
use std::io::{self, Write};
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::body::Body;
use axum::extract::rejection::QueryRejection;
use axum::extract::{Path as UrlPath, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use koloda_sync_proto::envelope::{is_attachment_id, Header};
use koloda_sync_proto::registry::{Group, Kind};
use koloda_sync_proto::transport::{
    AttachmentBody, Empty, ErrorCode, MissingAttachments, ATTACHMENT_MIMES, MAX_ATTACHMENT_BYTES, MAX_MISSING_IDS,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::auth;
use crate::data_dir::create_private_dirs;
use crate::http::{query, respond, respond_with_body, ApiError};
use crate::quota::Room;
use crate::server::{lock, Server, SpaceDb};

// INVARIANT: a staged upload is `.<id>.<uuid>.tmp` beside the stored files, which are named by their hex id alone.
const STAGED_PREFIX: char = '.';
const STAGED_SUFFIX: &str = ".tmp";
// WHY: the stale-device window. An offline device's pending edit that links an image again still finds it.
const COLLECT_AFTER_MS: u64 = 90 * 24 * 60 * 60 * 1000;

pub(crate) async fn put(
    State(server): State<Arc<Server>>,
    UrlPath((space, id)): UrlPath<(String, String)>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let checked = space.clone();
    respond_with_body(
        server,
        headers,
        body,
        move |server, scope, headers| auth::require_device(server, scope, headers, &checked).map(drop),
        move |server, scope, headers, request: Result<AttachmentBody, ApiError>| {
            let caller = auth::require_device(server, scope, headers, &space)?;
            check_id(&id)?;
            let attachment = request?;
            check(&id, &attachment)?;
            store(server, caller.space, &id, &attachment)?;
            Ok(Empty {})
        },
    )
    .await
}

pub(crate) async fn get(
    State(server): State<Arc<Server>>,
    UrlPath((space, id)): UrlPath<(String, String)>,
    headers: HeaderMap,
) -> Response {
    respond(server, headers, move |server, scope, headers| {
        let caller = auth::require_device(server, scope, headers, &space)?;
        check_id(&id)?;
        load(server, caller.space, &id)?.ok_or_else(|| ApiError::not_found("no device has uploaded this attachment"))
    })
    .await
}

// INVARIANT: a page searches `attachment_refs_attachment` from the id after which it starts, so later pages do not read
// every ref before them. The first page binds `''`, which sorts below every id.
pub(crate) const MISSING_PAGE: &str = "SELECT DISTINCT r.attachment FROM attachment_refs r
     WHERE r.attachment > ?1 AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.id = r.attachment)
     ORDER BY r.attachment
     LIMIT ?2";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct MissingQuery {
    after: Option<String>,
    limit: Option<usize>,
}

/// Ids that live entries link and no device has uploaded: after a restore, the bytes a backup lacks for entries it
/// holds, which no push reports because no device re-pushes those entries (`PROTOCOL.md` §Server restore).
pub(crate) async fn list_missing(
    State(server): State<Arc<Server>>,
    UrlPath(space): UrlPath<String>,
    params: Result<Query<MissingQuery>, QueryRejection>,
    headers: HeaderMap,
) -> Response {
    respond(server, headers, move |server, scope, headers| {
        let caller = auth::require_device(server, scope, headers, &space)?;
        let params = query(params)?;
        let limit = params.limit.unwrap_or(MAX_MISSING_IDS);
        if limit == 0 || limit > MAX_MISSING_IDS {
            return Err(ApiError::bad_request(format!("limit must be 1 to {MAX_MISSING_IDS}")));
        }
        let space = server.space(caller.space)?.ok_or_else(ApiError::unknown_space)?;
        let after = params.after.as_deref().unwrap_or("");
        let ids = lock(&space.reader)?
            .prepare(MISSING_PAGE)?
            .query_map(params![after, i64::try_from(limit).unwrap_or(i64::MAX)], |row| {
                row.get(0)
            })?
            .collect::<Result<Vec<String>, _>>()?;
        Ok(MissingAttachments { ids })
    })
    .await
}

pub(crate) fn check_id(id: &str) -> Result<(), ApiError> {
    if is_attachment_id(id) {
        Ok(())
    } else {
        Err(ApiError::bad_request("an attachment id is 64 lowercase hex characters"))
    }
}

fn check(id: &str, attachment: &AttachmentBody) -> Result<(), ApiError> {
    if attachment.bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err(ApiError::too_large(format!(
            "an attachment is at most {MAX_ATTACHMENT_BYTES} bytes"
        )));
    }
    if !ATTACHMENT_MIMES.contains(&attachment.mime.as_str()) {
        return Err(ApiError::bad_request(format!(
            "`{}` is not an accepted attachment type",
            attachment.mime
        )));
    }
    if format!("{:x}", Sha256::digest(&attachment.bytes)) != id {
        return Err(ApiError::bad_request("the bytes do not hash to the attachment id"));
    }
    Ok(())
}

/// Writes the bytes to a temporary file outside the lock, then renames it into place and records it under the space
/// writer lock, so a stored row always has its file.
fn store(server: &Server, space_id: Uuid, id: &str, attachment: &AttachmentBody) -> Result<(), ApiError> {
    let space = server.space(space_id)?.ok_or_else(ApiError::unknown_space)?;
    if is_stored(&*lock(&space.reader)?, id)? {
        return Ok(());
    }
    let quota = server.quota(space_id)?;
    // WHY: checked before staging too, so a space already over costs no write.
    if server.room(&*lock(&space.reader)?, quota)? != Room::Free {
        return Err(no_room());
    }
    let dir = server.attachments_dir(space_id);
    create_private_dirs(&dir).map_err(io_error)?;
    let staged = dir.join(format!("{STAGED_PREFIX}{id}.{}{STAGED_SUFFIX}", Uuid::new_v4()));
    let landed = write_synced(&staged, &attachment.bytes)
        .map_err(io_error)
        .and_then(|()| land(server, &space, quota, &dir, &staged, id, attachment));
    // INVARIANT: an upload that did not land leaves no staged file, and one that landed renamed it away, which reads
    // as `NotFound`. A failed upload answers with its own error; a staged file that cannot be removed now goes when
    // `serve` next starts (`remove_staged`).
    match (landed, fs::remove_file(&staged)) {
        (Ok(()), Err(error)) if error.kind() != io::ErrorKind::NotFound => Err(io_error(error)),
        (landed, _) => landed,
    }
}

pub(crate) fn no_room() -> ApiError {
    ApiError::new(
        StatusCode::INSUFFICIENT_STORAGE,
        ErrorCode::InsufficientStorage,
        "this space is over its quota or the server is low on disk",
    )
}

/// Renames the staged bytes into place and records them, unless another upload of the same id landed first.
fn land(
    server: &Server,
    space: &SpaceDb,
    quota: Option<u64>,
    dir: &Path,
    staged: &Path,
    id: &str,
    attachment: &AttachmentBody,
) -> Result<(), ApiError> {
    let mut conn = lock(&space.writer)?;
    let tx = conn.transaction()?;
    if is_stored(&tx, id)? {
        return Ok(());
    }
    // INVARIANT: the room is checked again under the writer lock, so a push that filled the space while the bytes
    // were staged cannot be overrun.
    if server.room(&tx, quota)? != Room::Free {
        return Err(no_room());
    }
    fs::rename(staged, dir.join(id)).map_err(io_error)?;
    File::open(dir).and_then(|dir| dir.sync_all()).map_err(io_error)?;
    let stored = Stored {
        mime: &attachment.mime,
        size: attachment.bytes.len() as u64,
        width: attachment.width,
        height: attachment.height,
    };
    record(&tx, id, &stored, server.now_ms())?;
    tx.commit()?;
    space.publish_upload();
    Ok(())
}

/// The metadata the server keeps for a stored attachment, whichever route stored it.
pub(crate) struct Stored<'a> {
    pub(crate) mime: &'a str,
    pub(crate) size: u64,
    pub(crate) width: Option<NonZeroU32>,
    pub(crate) height: Option<NonZeroU32>,
}

/// Records an attachment whose file is in place, unlinked from now if no live entry links it.
pub(crate) fn record(tx: &Connection, id: &str, stored: &Stored<'_>, now_ms: u64) -> Result<(), ApiError> {
    tx.execute(
        "INSERT INTO attachments (id, mime, size, width, height, stored_at, unlinked_since)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, CASE WHEN EXISTS (SELECT 1 FROM attachment_refs WHERE attachment = ?1)
                                              THEN NULL ELSE ?6 END)",
        params![
            id,
            stored.mime,
            stored.size,
            stored.width.map(|width| width.get()),
            stored.height.map(|height| height.get()),
            now_ms
        ],
    )?;
    Ok(())
}

fn load(server: &Server, space_id: Uuid, id: &str) -> Result<Option<AttachmentBody>, ApiError> {
    let space = server.space(space_id)?.ok_or_else(ApiError::unknown_space)?;
    let row = lock(&space.reader)?
        .query_row(
            "SELECT mime, width, height, size FROM attachments WHERE id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<u32>>(1)?,
                    row.get::<_, Option<u32>>(2)?,
                    row.get::<_, u64>(3)?,
                ))
            },
        )
        .optional()?;
    // WHY: the image route carries images up to its cap alone (`PROTOCOL.md` §Media routes). An older app that fetches
    // an audio or video file, or a larger image, here would fail its own check and drop the fetch; `not_found` keeps it
    // queued until it updates.
    let Some((mime, width, height, _)) = row
        .filter(|(mime, _, _, size)| ATTACHMENT_MIMES.contains(&mime.as_str()) && *size <= MAX_ATTACHMENT_BYTES as u64)
    else {
        return Ok(None);
    };
    match fs::read(server.attachments_dir(space_id).join(id)) {
        Ok(bytes) => Ok(Some(AttachmentBody {
            mime,
            width: width.and_then(NonZeroU32::new),
            height: height.and_then(NonZeroU32::new),
            bytes,
        })),
        // WHY: a collection may remove the file between the row read and this one; the attachment is gone either way.
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(io_error(error)),
    }
}

/// Removes the refs of every entry `entries` selects, and starts `unlinked_since` for each attachment that loses its
/// last ref, as `link` with no ids does for one entry.
pub(crate) fn unlink_entries(tx: &Connection, entries: &str, now_ms: u64) -> Result<(), ApiError> {
    tx.execute(
        &format!(
            "UPDATE attachments SET unlinked_since = coalesce(unlinked_since, ?1)
             WHERE id IN (SELECT attachment FROM attachment_refs WHERE entry IN ({entries}))
             AND NOT EXISTS (SELECT 1 FROM attachment_refs r WHERE r.attachment = attachments.id AND r.entry NOT IN ({entries}))"
        ),
        params![now_ms],
    )?;
    tx.execute(&format!("DELETE FROM attachment_refs WHERE entry IN ({entries})"), [])?;
    Ok(())
}

/// Replaces the attachments `entry` links with `ids`, and moves `unlinked_since` for every attachment that gained or
/// lost its last ref.
pub(crate) fn link(tx: &Connection, entry: &str, ids: &[String], now_ms: u64) -> Result<(), ApiError> {
    let mut statement = tx.prepare("SELECT attachment FROM attachment_refs WHERE entry = ?1")?;
    let previous = statement
        .query_map(params![entry], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    tx.execute("DELETE FROM attachment_refs WHERE entry = ?1", params![entry])?;
    for id in ids {
        tx.execute(
            "INSERT OR IGNORE INTO attachment_refs (entry, attachment) VALUES (?1, ?2)",
            params![entry, id],
        )?;
    }
    for id in previous.iter().chain(ids) {
        tx.execute(
            "UPDATE attachments SET unlinked_since =
                 CASE WHEN EXISTS (SELECT 1 FROM attachment_refs WHERE attachment = ?1) THEN NULL
                      ELSE coalesce(unlinked_since, ?2) END
             WHERE id = ?1",
            params![id, now_ms],
        )?;
    }
    Ok(())
}

/// The ids an entry `create` or `content` header links that the server holds no bytes for (`PROTOCOL.md` §Push
/// outcomes).
pub(crate) fn missing(conn: &Connection, header: &Header) -> Result<Vec<String>, ApiError> {
    if header.kind != Kind::Entries || !matches!(header.group, Some(Group::Create | Group::Content)) {
        return Ok(Vec::new());
    }
    let mut missing = Vec::new();
    for id in &header.refs.attachment_ids {
        if !is_stored(conn, id)? {
            missing.push(id.clone());
        }
    }
    Ok(missing)
}

/// Removes every attachment of the space that no entry has linked for more than 90 days, under the space writer lock,
/// so a concurrent upload of the same id never loses its file.
///
/// INVARIANT: rows go before files. A file left behind by a failure is harmless; a row without its file would tell
/// pushes the bytes are stored, and no device would upload them again.
pub(crate) fn collect(server: &Server, space_id: Uuid) -> Result<(), ApiError> {
    let space = server.space(space_id)?.ok_or_else(ApiError::unknown_space)?;
    let cutoff = server.now_ms().saturating_sub(COLLECT_AFTER_MS);
    let dir = server.attachments_dir(space_id);
    let mut conn = lock(&space.writer)?;
    let tx = conn.transaction()?;
    let collected = tx
        .prepare("DELETE FROM attachments WHERE unlinked_since < ?1 RETURNING id")?
        .query_map(params![cutoff], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    tx.commit()?;
    remove_files(collected.iter().map(|id| dir.join(id)))
}

/// Deletes every file, and then names the ones it could not delete.
///
/// WHY: their rows are gone already, so no later collection would come back for a file after one that failed.
pub(crate) fn remove_files(paths: impl Iterator<Item = PathBuf>) -> Result<(), ApiError> {
    let failed: Vec<String> = paths
        .filter_map(|path| match fs::remove_file(&path) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Some(format!("{}: {error}", path.display())),
            _ => None,
        })
        .collect();
    if failed.is_empty() {
        return Ok(());
    }
    Err(ApiError::internal(format!("not deleted: {}", failed.join("; "))))
}

/// Removes the staged files of uploads that never landed, in every space's directory under `root`.
pub(crate) fn remove_staged(root: &Path) -> io::Result<()> {
    let spaces = match fs::read_dir(root) {
        Ok(spaces) => spaces,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    for space in spaces {
        let space = space?;
        if !space.file_type()?.is_dir() {
            continue;
        }
        for entry in fs::read_dir(space.path())? {
            let entry = entry?;
            let is_staged = entry
                .file_name()
                .to_str()
                .is_some_and(|name| name.starts_with(STAGED_PREFIX) && name.ends_with(STAGED_SUFFIX));
            if is_staged {
                fs::remove_file(entry.path())?;
            }
        }
    }
    Ok(())
}

pub(crate) fn is_stored(conn: &Connection, id: &str) -> Result<bool, ApiError> {
    Ok(conn
        .query_row("SELECT 1 FROM attachments WHERE id = ?1", params![id], |_| Ok(()))
        .optional()?
        .is_some())
}

fn write_synced(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

pub(crate) fn io_error(error: io::Error) -> ApiError {
    if error.kind() == io::ErrorKind::StorageFull {
        return ApiError::new(
            StatusCode::INSUFFICIENT_STORAGE,
            ErrorCode::InsufficientStorage,
            format!("the server is out of disk: {error}"),
        );
    }
    ApiError::internal(format!("attachment store: {error}"))
}

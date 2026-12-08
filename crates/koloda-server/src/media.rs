//! Chunked transfer of card media (`PROTOCOL.md` §Media routes): metadata and ranged reads of stored files, uploads
//! under way, and their collection. A completed upload is an attachment like an uploaded image (`attachments.rs`).
//!
//! INVARIANT: a space's `media` lock serializes its chunk writes, completions, and upload collection, so no two of
//! them touch one upload file at once. It is taken before the writer lock.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::body::Body;
use axum::extract::rejection::QueryRejection;
use axum::extract::{Path as UrlPath, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use koloda_sync_proto::transport::{media_max_bytes, MediaChunk, MediaInfo, MediaUpload, MAX_MEDIA_CHUNK_BYTES};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::attachments::{check_id, io_error, is_stored, no_room, record, Stored};
use crate::auth;
use crate::data_dir::create_private_dirs;
use crate::http::{query, respond, respond_with_body, ApiError};
use crate::quota::Room;
use crate::server::{lock, Server, SpaceDb};

// INVARIANT: an upload under way is `.<id>.upload` beside the stored files. The leading dot keeps it out of the names
// a stored file can have, and the suffix keeps `remove_staged` from taking it at startup: an upload resumes.
const UPLOAD_SUFFIX: &str = ".upload";
const UPLOAD_EXPIRES_AFTER_MS: u64 = 24 * 60 * 60 * 1000;

pub(crate) async fn info(
    State(server): State<Arc<Server>>,
    UrlPath((space, id)): UrlPath<(String, String)>,
    headers: HeaderMap,
) -> Response {
    respond(server, headers, move |server, scope, headers| {
        let caller = auth::require_device(server, scope, headers, &space)?;
        check_id(&id)?;
        let space = server.space(caller.space)?.ok_or_else(ApiError::unknown_space)?;
        let info = stored_info(&*lock(&space.reader)?, &id)?;
        info.ok_or_else(not_uploaded)
    })
    .await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ReadQuery {
    offset: u64,
    length: u64,
}

pub(crate) async fn read(
    State(server): State<Arc<Server>>,
    UrlPath((space, id)): UrlPath<(String, String)>,
    params: Result<Query<ReadQuery>, QueryRejection>,
    headers: HeaderMap,
) -> Response {
    respond(server, headers, move |server, scope, headers| {
        let caller = auth::require_device(server, scope, headers, &space)?;
        check_id(&id)?;
        let ReadQuery { offset, length } = query(params)?;
        if length == 0 || length > MAX_MEDIA_CHUNK_BYTES as u64 {
            return Err(ApiError::bad_request(format!(
                "length must be 1 to {MAX_MEDIA_CHUNK_BYTES}"
            )));
        }
        let space_db = server.space(caller.space)?.ok_or_else(ApiError::unknown_space)?;
        let info = stored_info(&*lock(&space_db.reader)?, &id)?.ok_or_else(not_uploaded)?;
        if offset >= info.size {
            return Err(ApiError::bad_request(format!(
                "offset must be below the file's {} bytes",
                info.size
            )));
        }
        let path = server.attachments_dir(caller.space).join(&id);
        match read_range(&path, offset, length.min(info.size - offset)) {
            Ok(bytes) => Ok(MediaChunk { bytes }),
            // WHY: a collection may remove the file between the row read and this one; it is gone either way.
            Err(error) if error.kind() == io::ErrorKind::NotFound => Err(not_uploaded()),
            Err(error) => Err(io_error(error)),
        }
    })
    .await
}

pub(crate) async fn start(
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
        move |server, scope, headers, request: Result<MediaInfo, ApiError>| {
            let caller = auth::require_device(server, scope, headers, &space)?;
            check_id(&id)?;
            let info = request?;
            check(&info)?;
            begin(server, caller.space, &id, &info)
        },
    )
    .await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct AppendQuery {
    offset: u64,
}

pub(crate) async fn append(
    State(server): State<Arc<Server>>,
    UrlPath((space, id)): UrlPath<(String, String)>,
    params: Result<Query<AppendQuery>, QueryRejection>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let checked = space.clone();
    respond_with_body(
        server,
        headers,
        body,
        move |server, scope, headers| auth::require_device(server, scope, headers, &checked).map(drop),
        move |server, scope, headers, request: Result<MediaChunk, ApiError>| {
            let caller = auth::require_device(server, scope, headers, &space)?;
            check_id(&id)?;
            let AppendQuery { offset } = query(params)?;
            let chunk = request?;
            if chunk.bytes.is_empty() {
                return Err(ApiError::bad_request("a chunk holds at least one byte"));
            }
            if chunk.bytes.len() > MAX_MEDIA_CHUNK_BYTES {
                return Err(ApiError::too_large(format!(
                    "a chunk is at most {MAX_MEDIA_CHUNK_BYTES} bytes"
                )));
            }
            write_chunk(server, caller.space, &id, offset, &chunk.bytes)
        },
    )
    .await
}

/// Removes every upload of the space that has had no chunk for a day, with its file.
pub(crate) fn collect(server: &Server, space_id: Uuid) -> Result<(), ApiError> {
    let space = server.space(space_id)?.ok_or_else(ApiError::unknown_space)?;
    let _media = lock(&space.media)?;
    let cutoff = server.now_ms().saturating_sub(UPLOAD_EXPIRES_AFTER_MS);
    let expired = lock(&space.writer)?
        .prepare("DELETE FROM media_uploads WHERE written_at < ?1 RETURNING id")?
        .query_map(params![cutoff], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    let dir = server.attachments_dir(space_id);
    for id in expired {
        remove_if_present(&upload_path(&dir, &id))?;
    }
    Ok(())
}

fn check(info: &MediaInfo) -> Result<(), ApiError> {
    let Some(max_bytes) = media_max_bytes(&info.mime) else {
        return Err(ApiError::bad_request(format!(
            "`{}` is not an accepted attachment type",
            info.mime
        )));
    };
    if info.size == 0 {
        return Err(ApiError::bad_request("a media file holds at least one byte"));
    }
    if info.size > max_bytes as u64 {
        return Err(ApiError::too_large(format!(
            "a `{}` file is at most {max_bytes} bytes",
            info.mime
        )));
    }
    Ok(())
}

struct Upload {
    size: u64,
    received: u64,
    info: MediaInfo,
}

fn begin(server: &Server, space_id: Uuid, id: &str, info: &MediaInfo) -> Result<MediaUpload, ApiError> {
    let space = server.space(space_id)?.ok_or_else(ApiError::unknown_space)?;
    let _media = lock(&space.media)?;
    if let Some(stored) = stored_info(&*lock(&space.reader)?, id)? {
        return Ok(MediaUpload { offset: stored.size });
    }
    let dir = server.attachments_dir(space_id);
    let mut conn = lock(&space.writer)?;
    if let Some(upload) = select_upload(&conn, id)? {
        if upload.size != info.size {
            return Err(ApiError::bad_request(format!(
                "this upload is under way with {} bytes",
                upload.size
            )));
        }
        let offset = held_offset(&conn, &dir, id, &upload)?;
        return Ok(MediaUpload { offset });
    }
    if server.room(&conn, server.quota(space_id)?)? != Room::Free {
        return Err(no_room());
    }
    create_private_dirs(&dir).map_err(io_error)?;
    File::create(upload_path(&dir, id)).map_err(io_error)?;
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO media_uploads (id, mime, size, width, height, received, written_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)",
        params![
            id,
            info.mime,
            info.size,
            info.width.map(|width| width.get()),
            info.height.map(|height| height.get()),
            server.now_ms()
        ],
    )?;
    tx.commit()?;
    Ok(MediaUpload { offset: 0 })
}

fn write_chunk(server: &Server, space_id: Uuid, id: &str, offset: u64, bytes: &[u8]) -> Result<MediaUpload, ApiError> {
    let space = server.space(space_id)?.ok_or_else(ApiError::unknown_space)?;
    let _media = lock(&space.media)?;
    let dir = server.attachments_dir(space_id);
    let upload = {
        let conn = lock(&space.writer)?;
        let Some(upload) = select_upload(&conn, id)? else {
            return match stored_info(&conn, id)? {
                Some(stored) => Ok(MediaUpload { offset: stored.size }),
                None => Err(ApiError::not_found("no upload of this file is under way")),
            };
        };
        let held = held_offset(&conn, &dir, id, &upload)?;
        if offset != held {
            return Ok(MediaUpload { offset: held });
        }
        let end = offset.saturating_add(bytes.len() as u64);
        if end > upload.size {
            return Err(ApiError::bad_request(format!(
                "the chunk runs past the file's {} bytes",
                upload.size
            )));
        }
        if server.room(&conn, server.quota(space_id)?)? != Room::Free {
            return Err(no_room());
        }
        upload
    };
    // WHY: the bytes are written outside the writer lock, so a push does not wait on the disk; the media lock keeps
    // every other writer of this file out meanwhile.
    let path = upload_path(&dir, id);
    write_synced_at(&path, offset, bytes).map_err(io_error)?;
    let received = offset + bytes.len() as u64;
    if received < upload.size {
        lock(&space.writer)?.execute(
            "UPDATE media_uploads SET received = ?1, written_at = ?2 WHERE id = ?3",
            params![received, server.now_ms(), id],
        )?;
        return Ok(MediaUpload { offset: received });
    }
    complete(server, &space, &dir, id, &upload)?;
    Ok(MediaUpload { offset: upload.size })
}

/// Checks the finished file against its id, then stores it as an attachment; a mismatch discards the upload.
fn complete(server: &Server, space: &SpaceDb, dir: &Path, id: &str, upload: &Upload) -> Result<(), ApiError> {
    let path = upload_path(dir, id);
    let digest = hash(&path).map_err(io_error)?;
    let mut conn = lock(&space.writer)?;
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM media_uploads WHERE id = ?1", params![id])?;
    if digest != id {
        tx.commit()?;
        drop(conn);
        remove_if_present(&path)?;
        return Err(ApiError::bad_request("the bytes do not hash to the attachment id"));
    }
    if is_stored(&tx, id)? {
        tx.commit()?;
        drop(conn);
        return remove_if_present(&path);
    }
    fs::rename(&path, dir.join(id)).map_err(io_error)?;
    File::open(dir).and_then(|dir| dir.sync_all()).map_err(io_error)?;
    let stored = Stored {
        mime: &upload.info.mime,
        size: upload.size,
        width: upload.info.width,
        height: upload.info.height,
    };
    record(&tx, id, &stored, server.now_ms())?;
    tx.commit()?;
    space.publish_upload();
    Ok(())
}

/// The bytes of `upload` its file holds from the start, fixing the file and the row when they disagree.
///
/// WHY: `received` moves only after its chunk is synced, so a file past it holds a chunk whose reply never went;
/// it is cut back. A file short of it, or gone, was lost on disk, as by a restore; the upload resumes from what it
/// holds.
fn held_offset(conn: &Connection, dir: &Path, id: &str, upload: &Upload) -> Result<u64, ApiError> {
    let path = upload_path(dir, id);
    let on_disk = match fs::metadata(&path) {
        Ok(metadata) => metadata.len(),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            create_private_dirs(dir).map_err(io_error)?;
            File::create(&path).map_err(io_error)?;
            0
        }
        Err(error) => return Err(io_error(error)),
    };
    if on_disk == upload.received {
        return Ok(on_disk);
    }
    let held = on_disk.min(upload.received);
    OpenOptions::new()
        .write(true)
        .open(&path)
        .and_then(|file| file.set_len(held).and_then(|()| file.sync_all()))
        .map_err(io_error)?;
    conn.execute(
        "UPDATE media_uploads SET received = ?1 WHERE id = ?2",
        params![held, id],
    )?;
    Ok(held)
}

fn select_upload(conn: &Connection, id: &str) -> Result<Option<Upload>, ApiError> {
    Ok(conn
        .query_row(
            "SELECT mime, size, width, height, received FROM media_uploads WHERE id = ?1",
            params![id],
            |row| {
                let size: u64 = row.get(1)?;
                Ok(Upload {
                    size,
                    received: row.get(4)?,
                    info: MediaInfo {
                        mime: row.get(0)?,
                        size,
                        width: row.get::<_, Option<u32>>(2)?.and_then(NonZeroU32::new),
                        height: row.get::<_, Option<u32>>(3)?.and_then(NonZeroU32::new),
                    },
                })
            },
        )
        .optional()?)
}

fn stored_info(conn: &Connection, id: &str) -> Result<Option<MediaInfo>, ApiError> {
    Ok(conn
        .query_row(
            "SELECT mime, size, width, height FROM attachments WHERE id = ?1",
            params![id],
            |row| {
                Ok(MediaInfo {
                    mime: row.get(0)?,
                    size: row.get(1)?,
                    width: row.get::<_, Option<u32>>(2)?.and_then(NonZeroU32::new),
                    height: row.get::<_, Option<u32>>(3)?.and_then(NonZeroU32::new),
                })
            },
        )
        .optional()?)
}

fn not_uploaded() -> ApiError {
    ApiError::not_found("no device has uploaded this attachment")
}

fn upload_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!(".{id}{UPLOAD_SUFFIX}"))
}

fn read_range(path: &Path, offset: u64, length: u64) -> io::Result<Vec<u8>> {
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = Vec::with_capacity(usize::try_from(length).unwrap_or(0));
    file.take(length).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn write_synced_at(path: &Path, offset: u64, bytes: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).open(path)?;
    file.seek(SeekFrom::Start(offset))?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn hash(path: &Path) -> io::Result<String> {
    let mut hasher = Sha256::new();
    io::copy(&mut File::open(path)?, &mut hasher)?;
    Ok(format!("{:x}", hasher.finalize()))
}

fn remove_if_present(path: &Path) -> Result<(), ApiError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(io_error(error)),
    }
}

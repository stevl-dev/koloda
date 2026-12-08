//! The only reader and writer of attachment bytes: the `attachment_bytes` and `conversation_attachment_bytes` tables
//! — mirrors `@koloda/db-sqlite` `lib/attachment-bytes.ts` — and the media folder that holds card audio and video,
//! which the web host does not store.
//!
//! The kind picks the store; attachment metadata and refs never move. See `docs/decisions/MEDIA-STORAGE.md`.

use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

use crate::app::error::AppError;

// INVARIANT: a stored file is named by its hex id alone; a file being written is `.<uuid>.part` beside them, and a
// download under way is `.<id>.part`, which no id can be.
const PART_SUFFIX: &str = ".part";
const HEAD_BYTES: u64 = 4096;

pub(crate) fn put(conn: &Connection, id: &str, bytes: &[u8]) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO attachment_bytes (id, bytes) VALUES (?1, ?2)",
        params![id, bytes],
    )?;
    Ok(())
}

pub(crate) fn get(conn: &Connection, id: &str) -> Result<Option<Vec<u8>>, AppError> {
    conn.query_row("SELECT bytes FROM attachment_bytes WHERE id = ?1", params![id], |row| {
        row.get(0)
    })
    .optional()
    .map_err(AppError::from)
}

pub(crate) fn put_conversation(conn: &Connection, id: &str, bytes: &[u8]) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO conversation_attachment_bytes (id, bytes) VALUES (?1, ?2)",
        params![id, bytes],
    )?;
    Ok(())
}

pub(crate) fn get_conversation(conn: &Connection, id: &str) -> Result<Option<Vec<u8>>, AppError> {
    conn.query_row(
        "SELECT bytes FROM conversation_attachment_bytes WHERE id = ?1",
        params![id],
        |row| row.get(0),
    )
    .optional()
    .map_err(AppError::from)
}

/// Audio or video bytes synced to disk beside the media folder's files, until `place` names them by their id. One that
/// is never placed removes itself.
pub(crate) struct Staged {
    path: PathBuf,
    pub(crate) id: String,
    pub(crate) size: u64,
}

impl Staged {
    /// The first bytes of the staged file, enough to tell its format.
    pub(crate) fn head(&self) -> Result<Vec<u8>, AppError> {
        file_head(&self.path)
    }
}

/// The first bytes of a file, enough to tell its format.
pub(crate) fn file_head(path: &Path) -> Result<Vec<u8>, AppError> {
    let mut head = Vec::new();
    File::open(path)?.take(HEAD_BYTES).read_to_end(&mut head)?;
    Ok(head)
}

impl Drop for Staged {
    fn drop(&mut self) {
        // WHY: a placed file was renamed away, so this finds nothing; a staged file that cannot go now is a `.part`
        // file the sweep removes.
        drop(fs::remove_file(&self.path));
    }
}

pub(crate) fn stage_bytes(dir: &Path, bytes: &[u8]) -> Result<Staged, AppError> {
    stage(dir, |file, hasher| {
        file.write_all(bytes)?;
        hasher.update(bytes);
        Ok(bytes.len() as u64)
    })
}

/// Stages a copy of `source`, reading at most `max_bytes` and one more, so a source past them stages one byte past.
pub(crate) fn stage_file(dir: &Path, source: &Path, max_bytes: u64) -> Result<Staged, AppError> {
    let mut source = File::open(source)?.take(max_bytes.saturating_add(1));
    stage(dir, |file, hasher| {
        let mut buffer = vec![0; 1024 * 1024];
        let mut size = 0;
        loop {
            let read = source.read(&mut buffer)?;
            let Some(chunk) = buffer.get(..read).filter(|chunk| !chunk.is_empty()) else {
                return Ok(size);
            };
            file.write_all(chunk)?;
            hasher.update(chunk);
            size += read as u64;
        }
    })
}

fn stage(dir: &Path, write: impl FnOnce(&mut File, &mut Sha256) -> io::Result<u64>) -> Result<Staged, AppError> {
    fs::create_dir_all(dir)?;
    let path = dir.join(format!(".{}{PART_SUFFIX}", uuid::Uuid::new_v4()));
    let mut staged = Staged {
        path,
        id: String::new(),
        size: 0,
    };
    let mut file = File::create(&staged.path)?;
    let mut hasher = Sha256::new();
    staged.size = write(&mut file, &mut hasher)?;
    file.sync_all()?;
    staged.id = format!("{:x}", hasher.finalize());
    Ok(staged)
}

/// How many bytes of a download under way its file holds; 0 when none is under way.
pub(crate) fn download_len(dir: &Path, id: &str) -> Result<u64, AppError> {
    match fs::metadata(download_path(dir, id)) {
        Ok(metadata) => Ok(metadata.len()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(0),
        Err(error) => Err(error.into()),
    }
}

/// Writes a run of a download at `offset`, dropping whatever the file held past it, and syncs it.
pub(crate) fn write_download(dir: &Path, id: &str, offset: u64, bytes: &[u8]) -> Result<(), AppError> {
    fs::create_dir_all(dir)?;
    let mut file = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(download_path(dir, id))?;
    file.set_len(offset)?;
    file.seek(SeekFrom::Start(offset))?;
    file.write_all(bytes)?;
    file.sync_all()?;
    Ok(())
}

/// The finished download as staged bytes, hashed from its file; dropping them removes the file.
pub(crate) fn stage_download(dir: &Path, id: &str) -> Result<Option<Staged>, AppError> {
    let path = download_path(dir, id);
    let mut hasher = Sha256::new();
    let size = match File::open(&path) {
        Ok(mut file) => io::copy(&mut file, &mut hasher)?,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    Ok(Some(Staged {
        path,
        id: format!("{:x}", hasher.finalize()),
        size,
    }))
}

pub(crate) fn remove_download(dir: &Path, id: &str) -> Result<(), AppError> {
    remove_if_present(&download_path(dir, id))
}

fn download_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!(".{id}{PART_SUFFIX}"))
}

/// Names staged bytes by their id. Equal bytes have one id, so a file already there is replaced by the same bytes,
/// which also restores one that went missing.
pub(crate) fn place(dir: &Path, staged: &Staged) -> Result<(), AppError> {
    fs::rename(&staged.path, dir.join(&staged.id))?;
    File::open(dir)?.sync_all()?;
    Ok(())
}

/// The stored file of an audio or video attachment, or `None` when it is not there.
pub(crate) fn file_path(dir: &Path, id: &str) -> Option<PathBuf> {
    Some(dir.join(id)).filter(|path| path.is_file())
}

/// Up to `length` bytes of a stored audio or video file from `offset`, fewer at its end; `None` when the file is not
/// there.
pub(crate) fn read_range(dir: &Path, id: &str, offset: u64, length: usize) -> Result<Option<Vec<u8>>, AppError> {
    let mut file = match File::open(dir.join(id)) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = Vec::with_capacity(length);
    file.take(length as u64).read_to_end(&mut bytes)?;
    Ok(Some(bytes))
}

pub(crate) fn remove_files<'a>(dir: &Path, ids: impl IntoIterator<Item = &'a String>) -> Result<(), AppError> {
    for id in ids {
        remove_if_present(&dir.join(id))?;
    }
    Ok(())
}

/// Removes the files older than `before_ms` that no attachment row names, and staged files left by a failure.
///
/// INVARIANT: runs under the database lock, after the sweep's transaction commits, so no add places a file between
/// the row check and the removal.
pub(crate) fn sweep_orphans(conn: &Connection, dir: &Path, before_ms: i64) -> Result<(), AppError> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    for entry in entries {
        let entry = entry?;
        let modified_ms = entry
            .metadata()?
            .modified()?
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| i64::try_from(since.as_millis()).unwrap_or(i64::MAX));
        if modified_ms >= before_ms {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let is_staged = name.starts_with('.') && name.ends_with(PART_SUFFIX);
        let is_orphan = !is_staged
            && conn
                .query_row("SELECT 1 FROM attachments WHERE id = ?1", params![name], |_| Ok(()))
                .optional()?
                .is_none();
        if is_staged || is_orphan {
            remove_if_present(&entry.path())?;
        }
    }
    Ok(())
}

fn remove_if_present(path: &Path) -> Result<(), AppError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.into()),
    }
}

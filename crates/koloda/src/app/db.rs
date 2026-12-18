use rusqlite::{Connection, Transaction};
use serde::de::DeserializeOwned;
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use crate::app::error::AppError;
use crate::migrations;

pub const MIGRATIONS_TABLE: &str = "_migrations";

pub fn parse_json_column<T: DeserializeOwned>(column: usize, json: &str) -> Result<T, rusqlite::Error> {
    serde_json::from_str(json).map_err(|e| {
        // WHY: first arg is column index — callers used to pass `json.len()` / `content_str.len()`.
        rusqlite::Error::FromSqlConversionFailure(column, rusqlite::types::Type::Text, Box::new(e))
    })
}

#[derive(Clone)]
// INVARIANT: single SQLite connection — acceptable for a single-user desktop app.
// `with_conn` / `with_transaction` serialize all access; long reads block writes.
pub struct Database {
    conn: Arc<Mutex<Connection>>,
    media: Arc<MediaDir>,
}

/// The folder that holds every kind of card media beside the database file, `<database file name>.media`
/// (`docs/decisions/MEDIA-STORAGE.md`). An in-memory database gets a temporary one that goes with it.
struct MediaDir {
    path: PathBuf,
    is_temporary: bool,
}

impl MediaDir {
    fn beside(db_path: &Path) -> MediaDir {
        let mut name = db_path.file_name().unwrap_or_default().to_os_string();
        name.push(".media");
        MediaDir {
            path: db_path.with_file_name(name),
            is_temporary: false,
        }
    }

    fn temporary() -> MediaDir {
        MediaDir {
            path: std::env::temp_dir().join(format!("koloda-media-{}", uuid::Uuid::new_v4())),
            is_temporary: true,
        }
    }
}

impl Drop for MediaDir {
    fn drop(&mut self) {
        if self.is_temporary {
            // WHY: a folder that cannot go leaves only unused files in the system's temporary folder.
            drop(std::fs::remove_dir_all(&self.path));
        }
    }
}

impl Database {
    pub fn init(db_path: impl Into<PathBuf>) -> Result<Self, AppError> {
        let db_path = db_path.into();
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(AppError::from)?;
        }

        let mut conn = Connection::open(&db_path).map_err(AppError::from)?;

        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        // WHY: Wait out brief contention (e.g. an external process touching the file)
        // instead of surfacing an immediate SQLITE_BUSY as an `unknown` error.
        conn.pragma_update(None, "busy_timeout", 5000)?;

        migrations::runner().run(&mut conn).map_err(AppError::from)?;

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            media: Arc::new(MediaDir::beside(&db_path)),
        })
    }

    pub fn with_conn<T>(&self, f: impl FnOnce(&Connection) -> Result<T, AppError>) -> Result<T, AppError> {
        let guard = self.conn.lock().map_err(crate::app::error::from_db_lock_error)?;

        f(&guard)
    }

    pub fn with_transaction<T>(&self, f: impl FnOnce(&Transaction<'_>) -> Result<T, AppError>) -> Result<T, AppError> {
        let mut guard = self.conn.lock().map_err(crate::app::error::from_db_lock_error)?;
        let tx = guard.transaction().map_err(AppError::from)?;
        let result = f(&tx)?;
        tx.commit().map_err(AppError::from)?;

        Ok(result)
    }

    /// The file this database lives in, or `None` for an in-memory one.
    pub fn file_path(&self) -> Result<Option<PathBuf>, AppError> {
        self.with_conn(|conn| Ok(conn.path().filter(|path| !path.is_empty()).map(PathBuf::from)))
    }

    /// The folder that holds this database's audio and video files; it may not exist yet.
    pub fn media_dir(&self) -> &Path {
        &self.media.path
    }

    pub fn new(conn: Connection) -> Self {
        let media = match conn.path().filter(|path| !path.is_empty()) {
            Some(path) => MediaDir::beside(Path::new(path)),
            None => MediaDir::temporary(),
        };
        Self {
            conn: Arc::new(Mutex::new(conn)),
            media: Arc::new(media),
        }
    }

    pub fn in_memory() -> Result<Self, AppError> {
        let mut conn = Connection::open_in_memory().map_err(AppError::from)?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        migrations::runner().run(&mut conn).map_err(AppError::from)?;
        Ok(Self::new(conn))
    }
}

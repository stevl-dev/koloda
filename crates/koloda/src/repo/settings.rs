//! Settings row SQL — mirrors `@koloda/db-sqlite` `lib/settings.ts`.
//!
//! SQL, plus sync capture of the field groups a learning-settings write changed. Validation lives in `domain/settings`.

use std::str::FromStr;

use koloda_sync_proto::payload::{DefaultAlgorithm, DefaultTemplate, Payload, SettingValue};
use rusqlite::types::{FromSql, FromSqlResult, ValueRef};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

use crate::app::db::{parse_json_column, Database};
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::get_current_timestamp;
use crate::domain::settings::{SetSettingsValuesData, Settings, SettingsName, SettingsValue};
use crate::domain::settings_learning::{LearningDefaults, LearningSettings};
use crate::repo::sync::capture::Capture;

pub(crate) const LEARNING_SYNC_ID: &str = "learning";

impl FromSql for SettingsName {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        match value {
            ValueRef::Text(text) => Self::from_str(
                std::str::from_utf8(text).map_err(|e| rusqlite::types::FromSqlError::Other(Box::new(e)))?,
            )
            .map_err(|_parse_err| rusqlite::types::FromSqlError::InvalidType),
            _ => Err(rusqlite::types::FromSqlError::InvalidType),
        }
    }
}

fn get_settings_row(row: &rusqlite::Row<'_>) -> Result<Settings, rusqlite::Error> {
    let content_str: String = row.get(2)?;
    let content = parse_json_column(2, &content_str)?;

    Ok(Settings {
        id: row.get(0)?,
        name: row.get(1)?,
        content,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

pub fn get_settings(db: &Database, name: SettingsName) -> Result<Option<Settings>, AppError> {
    throw_known_error(error_codes::DB_GET, || db.with_conn(|conn| read_settings(conn, name)))
}

fn read_settings(conn: &Connection, name: SettingsName) -> Result<Option<Settings>, AppError> {
    conn.query_row(
        r#"
        SELECT id, name, content, created_at, updated_at
        FROM settings
        WHERE name = ?1
        LIMIT 1
        "#,
        params![name.to_string()],
        get_settings_row,
    )
    .optional()
    .map_err(AppError::from)
    .and_then(|settings| match settings {
        Some(mut settings) => {
            settings.content = name.normalize(settings.content)?;
            Ok(Some(settings))
        }
        None => Ok(None),
    })
}

/// Learning defaults for repo-level delete guards. `None` while learning settings are absent (pre-seed);
/// a present row that fails to parse or validate is `db.get`.
/// Connection-scoped so it can run inside a transaction (unlike [`get_settings`]).
pub(crate) fn learning_defaults(conn: &Connection) -> Result<Option<LearningDefaults>, AppError> {
    let content: Option<String> = conn
        .query_row(
            "SELECT content FROM settings WHERE name = ?1 LIMIT 1",
            params![SettingsName::Learning.to_string()],
            |row| row.get(0),
        )
        .optional()
        .map_err(AppError::from)?;

    let Some(content) = content else {
        return Ok(None);
    };
    // INVARIANT: a present row that does not parse or validate fails closed with `db.get`, like web `getSettings`.
    // Reading it as absent would skip the delete-default guards; `db.get` names the failed read, not the caller.
    let settings = parse_json_column::<LearningSettings>(0, &content)
        .map_err(AppError::from)
        .and_then(|settings| settings.validate().map(|()| settings))
        .map_err(|err| AppError::new(error_codes::DB_GET, err.details.or(Some(err.code))))?;
    Ok(Some(settings.defaults))
}

pub fn set_settings(db: &Database, name: SettingsName, content: Value) -> Result<Settings, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| write_generic_settings(tx, name, content))?;

        get_settings(db, name)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

fn write_generic_settings(tx: &Connection, name: SettingsName, content: Value) -> Result<(), AppError> {
    // INVARIANT: a generic write never changes AI profiles. A stored key and header values are kept under the
    // profile id alone, so a profile that changed provider or base URL here would carry them along, and one
    // dropped here would leave them in the store (AI-PROVIDERS.md, Editing a Profile and Storage). Profiles
    // change only through `repo/ai.rs`, which writes with `write_ai_settings`.
    let content = match name {
        SettingsName::Ai => with_stored_ai_profiles(tx, content)?,
        _ => content,
    };
    write_settings(tx, name, content)
}

pub(crate) fn write_ai_settings(db: &Database, content: Value) -> Result<(), AppError> {
    db.with_transaction(|tx| write_settings(tx, SettingsName::Ai, content))
}

fn with_stored_ai_profiles(conn: &Connection, mut content: Value) -> Result<Value, AppError> {
    let Some(object) = content.as_object_mut() else {
        return Ok(content);
    };
    let stored: Option<String> = conn
        .query_row(
            "SELECT content FROM settings WHERE name = ?1",
            params![SettingsName::Ai.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    let profiles = match stored {
        Some(text) => parse_json_column::<Value>(0, &text)?
            .get("profiles")
            .cloned()
            .unwrap_or_else(|| Value::Array(Vec::new())),
        None => Value::Array(Vec::new()),
    };
    object.insert("profiles".to_string(), profiles);
    Ok(content)
}

fn write_settings(tx: &Connection, name: SettingsName, content: Value) -> Result<(), AppError> {
    let content = name.normalize(content)?;
    let now = get_current_timestamp()?;

    if name != SettingsName::Learning {
        return upsert_settings(tx, name, &content, now);
    }

    let previous: Option<String> = tx
        .query_row(
            "SELECT content FROM settings WHERE name = ?1",
            params![name.to_string()],
            |row| row.get(0),
        )
        .optional()?;
    upsert_settings(tx, name, &content, now)?;
    // WHY: the previous document is compared as a read sees it, normalized, so a key it lacks a defaulted
    // field of is not captured again on every save. One that does not normalize counts as absent, so every key
    // is captured.
    let previous = previous
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| name.normalize(value).ok());
    let mut capture = Capture::begin(tx)?;
    for payload in learning_payloads(previous.as_ref(), &content) {
        capture.write(LEARNING_SYNC_ID, None, &payload)?;
    }
    Ok(())
}

pub(crate) fn upsert_settings(
    conn: &Connection,
    name: SettingsName,
    content: &Value,
    now: i64,
) -> Result<(), AppError> {
    conn.execute(
        r#"
        INSERT INTO settings (name, content, created_at, updated_at)
        VALUES (?1, ?2, ?3, NULL)
        ON CONFLICT(name) DO UPDATE SET
            content = excluded.content,
            updated_at = ?4
        "#,
        params![name.to_string(), content.to_string(), now, now],
    )?;

    Ok(())
}

// INVARIANT: each learning key is its own sync group; only keys whose value changed are captured
// (crates/koloda-sync-proto/PROTOCOL.md, Field groups and merge). Other settings slices do not sync.
pub(crate) fn learning_payloads(previous: Option<&Value>, next: &Value) -> Vec<Payload> {
    let mut payloads = Vec::new();
    let changed = |pointer: &str| previous.and_then(|value| value.pointer(pointer)) != next.pointer(pointer);

    if changed("/defaults/algorithm") {
        if let Some(algorithm_id) = next.pointer("/defaults/algorithm").and_then(Value::as_str) {
            payloads.push(Payload::LearningDefaultAlgorithm(DefaultAlgorithm {
                algorithm_id: algorithm_id.to_string(),
            }));
        }
    }
    if changed("/defaults/template") {
        if let Some(template_id) = next.pointer("/defaults/template").and_then(Value::as_str) {
            payloads.push(Payload::LearningDefaultTemplate(DefaultTemplate {
                template_id: template_id.to_string(),
            }));
        }
    }

    type ValueGroup = (&'static str, fn(SettingValue) -> Payload);
    let keys: [ValueGroup; 4] = [
        ("/dailyLimits", Payload::LearningDailyLimits),
        ("/dayStartsAt", Payload::LearningDayStartsAt),
        ("/learnAheadLimit", Payload::LearningLearnAheadLimit),
        ("/typedAnswer", Payload::LearningTypedAnswer),
    ];
    for (pointer, payload) in keys {
        if let Some(value) = next.pointer(pointer).filter(|_| changed(pointer)) {
            let value = SettingValue {
                value: value.to_string(),
            };
            payloads.push(payload(value));
        }
    }

    payloads
}

pub fn patch_settings(db: &Database, name: SettingsName, patch: Value) -> Result<Settings, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        // INVARIANT: the read, the merge, and the write share one transaction. Sync apply writes this row from the
        // host's sync worker; a pull landing between a separate read and write would be overwritten, then captured
        // and pushed back as a local change, reverting the other device's edit.
        db.with_transaction(|tx| {
            let existing = throw_known_error(error_codes::DB_GET, || read_settings(tx, name))?
                .ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))?;
            let mut merged = existing.content;
            // INVARIANT: patches merge per RFC 7386 — `null` deletes a key so the
            // schema default refills it, arrays replace wholesale. This is part of
            // the shared patch contract, not a Rust detail. Twin: mergePatch in
            // libs/db-sqlite/src/lib/settings.ts.
            json_patch::merge(&mut merged, &patch);

            write_generic_settings(tx, name, merged)
        })?;

        get_settings(db, name)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

/// Sets each value and leaves the rest of its row as stored; returns the values they replaced, in the same order.
// INVARIANT: every row is read, checked, and written in one transaction, so all the values are saved or none, and a
// write or a pull that lands around this one keeps its own values.
// WHY: not a merge patch, whose `null` deletes a key: here `null` is a value, such as no daily limit.
// Twin: `setSettingsValues` in libs/db-sqlite/src/lib/settings.ts.
pub fn set_settings_values(db: &Database, data: SetSettingsValuesData) -> Result<Vec<Value>, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let mut rows: Vec<(SettingsName, Value, Value)> = Vec::new();
            for SettingsValue { name, .. } in &data.values {
                if rows.iter().any(|(row, ..)| row == name) {
                    continue;
                }
                let stored = throw_known_error(error_codes::DB_GET, || read_settings(tx, *name))?
                    .ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))?
                    .content;
                rows.push((*name, stored.clone(), stored));
            }

            let mut replaced = Vec::with_capacity(data.values.len());
            for SettingsValue { name, path, value } in data.values {
                let Some((_, stored, next)) = rows.iter_mut().find(|(row, ..)| *row == name) else {
                    continue;
                };
                let old = path.iter().try_fold(&*stored, |parent, key| parent.get(key));
                replaced.push(old.cloned().unwrap_or(Value::Null));
                set_value_at(next, &path, value)?;
            }

            for (name, stored, next) in rows {
                let next = name.normalize(next)?;
                if next != stored {
                    write_generic_settings(tx, name, next)?;
                }
            }
            Ok(replaced)
        })
    })
}

fn set_value_at(content: &mut Value, path: &[String], value: Value) -> Result<(), AppError> {
    let no_setting = || {
        AppError::new(
            error_codes::DB_UPDATE,
            Some(format!("No setting at {}", path.join("."))),
        )
    };
    let (key, parents) = path.split_last().ok_or_else(no_setting)?;
    let parent = parents
        .iter()
        .try_fold(content, |parent, key| parent.get_mut(key))
        .and_then(Value::as_object_mut)
        .ok_or_else(no_setting)?;
    parent.insert(key.clone(), value);
    Ok(())
}

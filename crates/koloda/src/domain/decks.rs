//! Deck rows — mirrors `@koloda/srs` `deckValidation`.

use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::common::{
    deserialize_optional_patch, trim_js_whitespace, validate_notes, validate_title, validate_uuid,
};
use crate::domain::time::{
    deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp, serialize_timestamp,
};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Deck {
    pub id: String,
    pub title: String,
    pub algorithm_id: String,
    pub template_id: String,
    // WHY: empty notes are left out, as web's Zod rows leave them out; `default` accepts a missing key or `null`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub notes: Option<String>,
    /// Markdown by the deck's author, for the people who study it; `notes` are the user's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub description: Option<String>,
    // INVARIANT: the resolved parent, never the stored one: null for a root, an orphan, or the deck that breaks a
    // cycle (`DECK_TREE_CTES` in `repo/decks.rs`).
    pub parent_id: Option<String>,
    // WHY: accepts the RFC 3339 string `serialize_timestamp` emits, so the wire shape round-trips.
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
    #[serde(
        default,
        deserialize_with = "deserialize_optional_timestamp",
        serialize_with = "serialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub updated_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct InsertDeckData {
    pub title: String,
    pub algorithm_id: String,
    pub template_id: String,
    // WHY: missing or `null` adds the deck at the root.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional = nullable))]
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateDeckValues {
    pub title: String,
    pub algorithm_id: String,
    pub template_id: String,
    // WHY: full-update semantics like the TS layer — None clears the note (stores NULL).
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub notes: Option<String>,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub description: Option<String>,
    // WHY: unlike the other values, a patch: missing keeps the parent, so a form without a parent picker (the phone's)
    // never moves a deck; `null` moves it to the root.
    #[serde(default, deserialize_with = "deserialize_optional_patch")]
    #[cfg_attr(feature = "ts", ts(optional, type = "string | null"))]
    pub parent_id: Option<Option<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateDeckData {
    pub id: String,
    pub values: UpdateDeckValues,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DeleteDeckData {
    pub id: String,
}

/// What deleting a deck removes: the deck with every deck below it, and their cards.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DeckSubtreeTotals {
    // INVARIANT: counts the deck itself, so it is 0 only for a deck that does not exist.
    pub decks: i64,
    pub cards: i64,
}

// INVARIANT: twin of `optionalDeckDescriptionSchema` in `@koloda/app`.
const DESCRIPTION_MAX_LENGTH: usize = 16_384;

fn validate_description(description: Option<&str>) -> Result<(), AppError> {
    // WHY: UTF-16 units, as `validate_notes` counts them.
    let length = description.map_or(0, |value| trim_js_whitespace(value).encode_utf16().count());
    if length > DESCRIPTION_MAX_LENGTH {
        return Err(AppError::new(
            error_codes::VALIDATION_DECKS_DESCRIPTION_TOO_LONG,
            Some(format!("Max length: {DESCRIPTION_MAX_LENGTH}")),
        ));
    }
    Ok(())
}

impl InsertDeckData {
    pub fn validate(&self) -> Result<(), AppError> {
        validate_title(&self.title)?;
        validate_uuid(&self.algorithm_id, error_codes::VALIDATION_DECKS_ALGORITHM)?;
        validate_uuid(&self.template_id, error_codes::VALIDATION_DECKS_TEMPLATE)?;
        if let Some(parent_id) = &self.parent_id {
            validate_uuid(parent_id, error_codes::VALIDATION_DECKS_PARENT)?;
        }
        Ok(())
    }
}

impl UpdateDeckValues {
    pub fn validate(&self) -> Result<(), AppError> {
        validate_title(&self.title)?;
        validate_uuid(&self.algorithm_id, error_codes::VALIDATION_DECKS_ALGORITHM)?;
        validate_uuid(&self.template_id, error_codes::VALIDATION_DECKS_TEMPLATE)?;
        validate_notes(self.notes.as_deref())?;
        validate_description(self.description.as_deref())?;
        if let Some(Some(parent_id)) = &self.parent_id {
            validate_uuid(parent_id, error_codes::VALIDATION_DECKS_PARENT)?;
        }
        Ok(())
    }
}

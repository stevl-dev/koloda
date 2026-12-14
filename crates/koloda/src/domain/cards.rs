//! Card rows and FSRS progress fields — mirrors `@koloda/srs` `cardValidation`.
//!
//! `CardState` ints map to lesson/review SQL buckets (see `CardState` below).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use crate::app::error::{error_codes, AppError};
use crate::domain::progress::{
    validate_difficulty, validate_lapses, validate_learning_steps, validate_reps, validate_scheduled_days,
    validate_stability, validate_state,
};
use crate::domain::templates::TemplateField;
use crate::domain::time::{
    default_now, deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp,
    serialize_timestamp,
};

pub type CardContent = HashMap<String, CardContentField>;

/// FSRS card/review state integers stored in SQLite (mirrors `ts-fsrs` `State`).
///
/// Lesson/review SQL buckets: New → untouched; Learning+Relearning → learn; Review → review.
#[repr(i32)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CardState {
    New = 0,
    Learning = 1,
    Review = 2,
    Relearning = 3,
}

impl CardState {
    pub const MIN: i32 = Self::New as i32;
    pub const MAX: i32 = Self::Relearning as i32;

    pub const fn as_i32(self) -> i32 {
        self as i32
    }

    pub fn is_valid(state: i32) -> bool {
        (Self::MIN..=Self::MAX).contains(&state)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CardContentField {
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Card {
    pub id: String,
    pub deck_id: String,
    pub template_id: String,
    pub content: CardContent,
    pub state: i32,
    #[serde(
        default,
        deserialize_with = "deserialize_optional_timestamp",
        serialize_with = "serialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub due_at: Option<i64>,
    // INVARIANT: wire/DTO are numbers; untouched is 0, never JSON null.
    // Twin of `@koloda/srs` `z.number().default(0)` and CARDS.md §Scheduling Data.
    // Do not restore `Option<f64>` because the SQLite column is nullable.
    #[serde(default)]
    pub stability: f64,
    #[serde(default)]
    pub stability_fast: f64,
    #[serde(default)]
    pub difficulty: f64,
    // WHY: fractional — FSRS-7 schedules sub-day steps as parts of a day.
    pub scheduled_days: f64,
    pub learning_steps: i32,
    pub reps: i32,
    pub lapses: i32,
    #[serde(
        default,
        deserialize_with = "deserialize_optional_timestamp",
        serialize_with = "serialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub last_reviewed_at: Option<i64>,
    // WHY: accepts the RFC 3339 string `serialize_timestamp` emits, so the wire shape round-trips.
    #[serde(
        default = "default_now",
        deserialize_with = "deserialize_timestamp",
        serialize_with = "serialize_timestamp"
    )]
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
pub struct CardCount {
    pub deck_id: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct InsertCardData {
    pub deck_id: String,
    pub template_id: String,
    pub content: CardContent,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub state: Option<i32>,
    #[serde(default, deserialize_with = "deserialize_optional_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date | null", optional = nullable))]
    pub due_at: Option<i64>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub stability: Option<f64>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub stability_fast: Option<f64>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub difficulty: Option<f64>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub scheduled_days: Option<f64>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub learning_steps: Option<i32>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub reps: Option<i32>,
    #[cfg_attr(feature = "ts", ts(optional))]
    pub lapses: Option<i32>,
    #[serde(default, deserialize_with = "deserialize_optional_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date | null", optional = nullable))]
    pub last_reviewed_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateCardValues {
    pub content: CardContent,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateCardData {
    pub id: String,
    pub values: UpdateCardValues,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UpdateCardProgress {
    pub id: String,
    pub state: i32,
    #[serde(deserialize_with = "deserialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub due_at: i64,
    pub stability: f64,
    pub stability_fast: f64,
    pub difficulty: f64,
    pub scheduled_days: f64,
    pub learning_steps: i32,
    pub reps: i32,
    pub lapses: i32,
    #[serde(default, deserialize_with = "deserialize_optional_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub last_reviewed_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DeleteCardData {
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DeleteCardsData {
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ResetCardProgressData {
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ResetCardsProgressData {
    pub ids: Vec<String>,
}

/// Per-item batch-add result — mirrors `@koloda/srs` `InsertCardsResponse`.
///
/// Success items omit `error` (serialize as `{}`); failures keep the structured
/// `code`/`details` so consumers can translate codes instead of parsing strings.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AddCardsItemResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub error: Option<AddCardsItemError>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AddCardsItemError {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub details: Option<String>,
}

impl From<AppError> for AddCardsItemError {
    fn from(err: AppError) -> Self {
        Self {
            code: err.code,
            details: err.details,
        }
    }
}

pub type AddCardsResponse = Vec<AddCardsItemResult>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GetCardsParams {
    pub deck_id: String,
    /// Also reads the cards of every deck below `deck_id`.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub with_subdecks: Option<bool>,
}

impl InsertCardData {
    pub fn validate(&self, template_fields: &[TemplateField]) -> Result<(), AppError> {
        validate_content(&self.content, template_fields)?;
        validate_state(self.state.unwrap_or(0), error_codes::VALIDATION_CARDS_PROGRESS_STATE)?;
        if let Some(stability) = self.stability {
            validate_stability(stability, error_codes::VALIDATION_CARDS_PROGRESS_STABILITY)?;
        }
        if let Some(stability_fast) = self.stability_fast {
            validate_stability(stability_fast, error_codes::VALIDATION_CARDS_PROGRESS_STABILITY_FAST)?;
        }
        if let Some(difficulty) = self.difficulty {
            validate_difficulty(difficulty, error_codes::VALIDATION_CARDS_PROGRESS_DIFFICULTY)?;
        }
        validate_scheduled_days(
            self.scheduled_days.unwrap_or(0.0),
            error_codes::VALIDATION_CARDS_PROGRESS_SCHEDULED_DAYS,
        )?;
        validate_learning_steps(
            self.learning_steps.unwrap_or(0),
            error_codes::VALIDATION_CARDS_PROGRESS_LEARNING_STEPS,
        )?;
        validate_reps(self.reps.unwrap_or(0), error_codes::VALIDATION_CARDS_PROGRESS_REPS)?;
        validate_lapses(self.lapses.unwrap_or(0), error_codes::VALIDATION_CARDS_PROGRESS_LAPSES)?;
        Ok(())
    }
}

impl UpdateCardValues {
    pub fn validate(&self, template_fields: &[TemplateField]) -> Result<(), AppError> {
        validate_content(&self.content, template_fields)
    }
}

impl UpdateCardProgress {
    pub fn validate(&self) -> Result<(), AppError> {
        validate_state(self.state, error_codes::VALIDATION_CARDS_PROGRESS_STATE)?;
        validate_stability(self.stability, error_codes::VALIDATION_CARDS_PROGRESS_STABILITY)?;
        validate_stability(
            self.stability_fast,
            error_codes::VALIDATION_CARDS_PROGRESS_STABILITY_FAST,
        )?;
        validate_difficulty(self.difficulty, error_codes::VALIDATION_CARDS_PROGRESS_DIFFICULTY)?;
        validate_scheduled_days(
            self.scheduled_days,
            error_codes::VALIDATION_CARDS_PROGRESS_SCHEDULED_DAYS,
        )?;
        validate_learning_steps(
            self.learning_steps,
            error_codes::VALIDATION_CARDS_PROGRESS_LEARNING_STEPS,
        )?;
        validate_reps(self.reps, error_codes::VALIDATION_CARDS_PROGRESS_REPS)?;
        validate_lapses(self.lapses, error_codes::VALIDATION_CARDS_PROGRESS_LAPSES)?;
        Ok(())
    }
}

fn validate_content(content: &CardContent, template_fields: &[TemplateField]) -> Result<(), AppError> {
    // CARDS.md §Card Content: every template field must be present; optional fields may be empty.
    // WHY: Twin of `@koloda/srs` `getCardContentValidation` (`z.object` rejects absent keys); missing
    // keys reuse field-empty because the UI catalog translates only that code.
    for field in template_fields {
        let field_value = content.get(field.id.as_str()).ok_or_else(|| {
            AppError::new(
                error_codes::VALIDATION_CARDS_CONTENT_FIELD_EMPTY,
                Some(format!("Field id: {}", field.id)),
            )
        })?;

        if field.is_required && field_value.text.is_empty() {
            return Err(AppError::new(
                error_codes::VALIDATION_CARDS_CONTENT_FIELD_EMPTY,
                Some(format!("Field id: {}", field.id)),
            ));
        }
    }

    Ok(())
}

// WHY: twin of `@koloda/srs` `getCardContentValidation`, whose `z.object` strips keys it does not list.
// Values for fields outside the card's template are not stored (CARDS.md §Card Content).
pub fn template_content(content: &CardContent, template_fields: &[TemplateField]) -> CardContent {
    content
        .iter()
        .filter(|(key, _)| template_fields.iter().any(|field| field.id == **key))
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect()
}

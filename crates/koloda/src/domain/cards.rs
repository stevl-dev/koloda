//! Card rows and FSRS progress fields — mirrors `@koloda/srs` `cardValidation`.
//!
//! `CardState` ints map to lesson/review SQL buckets (see `CardState` below).

use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::entries::EntryContent;
use crate::domain::progress::{
    validate_difficulty, validate_lapses, validate_learning_steps, validate_reps, validate_scheduled_days,
    validate_stability, validate_state,
};
use crate::domain::time::{
    default_now, deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp,
    serialize_timestamp,
};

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
pub struct Card {
    pub id: String,
    pub entry_id: String,
    pub layout_id: String,
    /// The cloze number the card hides, 0 for a card of a layout that is not cloze.
    pub cloze_number: u32,
    // WHY: a card row carries its entry's deck, template, and content, joined, so views and lessons read one row.
    pub deck_id: String,
    pub template_id: String,
    pub content: EntryContent,
    pub tags: Vec<String>,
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
    #[serde(default)]
    pub is_suspended: bool,
    // WHY: accepts the RFC 3339 string `serialize_timestamp` emits, so the wire shape round-trips.
    #[serde(
        default = "default_now",
        deserialize_with = "deserialize_timestamp",
        serialize_with = "serialize_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
    /// The entry's last content change.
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
    /// The deck's cards.
    pub count: i64,
    /// The deck's entries; one entry makes a card per layout that shows something of it.
    pub entry_count: i64,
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
pub struct ResetCardProgressData {
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ResetCardsProgressData {
    pub ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CardDueDate {
    pub id: String,
    #[serde(deserialize_with = "deserialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub due_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SetCardsDueDateData {
    pub cards: Vec<CardDueDate>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SetCardsSuspendedData {
    pub ids: Vec<String>,
    pub is_suspended: bool,
}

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

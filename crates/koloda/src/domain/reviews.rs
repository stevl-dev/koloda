//! Review rows and learning-day totals — mirrors `@koloda/srs` `reviewRowSchema`.

use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::progress::{
    validate_difficulty, validate_learning_steps, validate_scheduled_days, validate_stability, validate_state,
};
use crate::domain::settings_learning::{is_bucket_over_daily_limit, is_finite_daily_limit_over, DailyLimits};
use crate::domain::time::{
    deserialize_optional_timestamp, deserialize_timestamp, serialize_optional_timestamp, serialize_timestamp,
};

/// The rating of a row that records a due date set by hand (CARDS.md, Setting a Due Date).
///
/// INVARIANT: such a row is ignored, and its `due_at` and `scheduled_days` are the values that were set.
pub const RATING_NONE: i32 = 0;
const RATING_MIN: i32 = 1;
const RATING_MAX: i32 = 4;

/// One ts-fsrs review log — mirrors `@koloda/srs` `reviewRowSchema`.
///
/// `state` through `learning_steps` and both `due_at` and `last_reviewed_at` are the card's values before the grade.
/// A row with no rating differs, see [`RATING_NONE`].
/// `reviewed_at` is when the grade happened in the scheduler; `created_at` is when the row was written.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub id: String,
    pub card_id: String,
    pub rating: i32,
    pub state: i32,
    // INVARIANT: required timestamp — ts-fsrs always supplies the pre-review `dueAt`. Twin of `@koloda/srs` `z.date()`.
    // Card `due_at` stays optional (untouched rows).
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub due_at: i64,
    #[serde(
        default,
        deserialize_with = "deserialize_optional_timestamp",
        serialize_with = "serialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub last_reviewed_at: Option<i64>,
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub reviewed_at: i64,
    pub stability: f64,
    pub stability_fast: f64,
    pub difficulty: f64,
    pub scheduled_days: f64,
    pub learning_steps: i32,
    pub time: i32,
    pub is_ignored: bool,
    // WHY: also accepts the RFC 3339 string `serialize_timestamp` emits, so the wire
    // shape round-trips — `Review` is output-only today, but the asymmetry would
    // otherwise hide from the serde wire tests.
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct InsertReviewData {
    pub card_id: String,
    pub rating: i32,
    pub state: i32,
    // INVARIANT: required timestamp — ts-fsrs always supplies the pre-review `dueAt`. Twin of `@koloda/srs` `z.date()`.
    // Card `due_at` stays optional (untouched rows).
    #[serde(deserialize_with = "deserialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub due_at: i64,
    #[serde(default, deserialize_with = "deserialize_optional_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub last_reviewed_at: Option<i64>,
    #[serde(deserialize_with = "deserialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub reviewed_at: i64,
    pub stability: f64,
    pub stability_fast: f64,
    pub difficulty: f64,
    pub scheduled_days: f64,
    pub learning_steps: i32,
    pub time: i32,
    pub is_ignored: bool,
}

impl InsertReviewData {
    /// A grade, as a lesson submits it.
    pub fn validate(&self) -> Result<(), AppError> {
        validate_rating(self.rating)?;
        self.validate_progress()
    }

    /// Any stored review, as sync brings it: a grade, or an ignored row with no rating.
    pub fn validate_row(&self) -> Result<(), AppError> {
        if !(self.rating == RATING_NONE && self.is_ignored) {
            validate_rating(self.rating)?;
        }
        self.validate_progress()
    }

    fn validate_progress(&self) -> Result<(), AppError> {
        validate_state(self.state, error_codes::VALIDATION_REVIEWS_STATE)?;
        validate_stability(self.stability, error_codes::VALIDATION_REVIEWS_STABILITY)?;
        validate_stability(self.stability_fast, error_codes::VALIDATION_REVIEWS_STABILITY_FAST)?;
        validate_difficulty(self.difficulty, error_codes::VALIDATION_REVIEWS_DIFFICULTY)?;
        validate_scheduled_days(self.scheduled_days, error_codes::VALIDATION_REVIEWS_SCHEDULED_DAYS)?;
        validate_learning_steps(self.learning_steps, error_codes::VALIDATION_REVIEWS_LEARNING_STEPS)?;
        validate_time(self.time)?;
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GetReviewsData {
    pub card_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CardReviewTotals {
    pub card_id: String,
    pub count: i64,
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetReviewTotalsParams {
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReviewTotals {
    pub untouched: i64,
    pub learn: i64,
    pub review: i64,
    pub total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TodaysReviewTotalsMeta {
    pub is_untouched_over_the_limit: bool,
    pub is_learn_over_the_limit: bool,
    pub is_review_over_the_limit: bool,
    pub is_total_over_the_limit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TodaysReviewTotals {
    pub daily_limits: DailyLimits,
    pub review_totals: ReviewTotals,
    pub meta: TodaysReviewTotalsMeta,
}

/// Pure daily-limit policy — mirrors `@koloda/srs` `calculateTodaysReviewTotals`.
///
/// Replaces `review_totals.total` with the sum of buckets whose limit type has
/// `counts = true`, then derives the over-limit flags against those normalized
/// totals. Keep in sync with the TS implementation when limits policy changes.
pub fn calculate_todays_review_totals(
    mut review_totals: ReviewTotals,
    daily_limits: DailyLimits,
) -> TodaysReviewTotals {
    // INVARIANT: only buckets whose limit has `counts = true` contribute to
    // `total`, so "today's total" ignores non-counted types.
    review_totals.total = [
        (daily_limits.untouched.counts, review_totals.untouched),
        (daily_limits.learn.counts, review_totals.learn),
        (daily_limits.review.counts, review_totals.review),
    ]
    .into_iter()
    .fold(
        0_i64,
        |total, (counts, value)| {
            if counts {
                total + value
            } else {
                total
            }
        },
    );

    let meta = TodaysReviewTotalsMeta {
        is_untouched_over_the_limit: is_bucket_over_daily_limit(
            daily_limits.untouched.counts,
            review_totals.untouched,
            daily_limits.untouched.value,
            review_totals.total,
            daily_limits.total,
        ),
        is_learn_over_the_limit: is_bucket_over_daily_limit(
            daily_limits.learn.counts,
            review_totals.learn,
            daily_limits.learn.value,
            review_totals.total,
            daily_limits.total,
        ),
        is_review_over_the_limit: is_bucket_over_daily_limit(
            daily_limits.review.counts,
            review_totals.review,
            daily_limits.review.value,
            review_totals.total,
            daily_limits.total,
        ),
        is_total_over_the_limit: is_finite_daily_limit_over(daily_limits.total, review_totals.total, true),
    };

    TodaysReviewTotals {
        daily_limits,
        review_totals,
        meta,
    }
}

fn validate_rating(rating: i32) -> Result<(), AppError> {
    if !(RATING_MIN..=RATING_MAX).contains(&rating) {
        return Err(AppError::new(
            error_codes::VALIDATION_REVIEWS_RATING,
            Some(format!("Invalid review rating: {}", rating)),
        ));
    }
    Ok(())
}

fn validate_time(time: i32) -> Result<(), AppError> {
    if time < 0 {
        return Err(AppError::new(
            error_codes::VALIDATION_REVIEWS_TIME,
            Some(format!("Invalid review time: {}", time)),
        ));
    }
    Ok(())
}

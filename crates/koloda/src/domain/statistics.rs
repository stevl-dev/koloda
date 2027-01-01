//! Statistics aggregates over the review log and card scheduling — mirrors `@koloda/srs` `statistics.ts`.
//!
//! A review belongs to the learning day of its `created_at`, as today's review totals count it
//! (`docs/specs/LEARNING-SETTINGS.md` §Learning Day), so the statistics' today equals the Dashboard's.
//! A learning day is named by the local calendar date its window starts on.

use chrono::{DateTime, TimeZone, Timelike};
use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::cards::CardState;
use crate::domain::learning_day::learning_day_range_at;
use crate::domain::time::{deserialize_optional_timestamp, serialize_optional_timestamp};

/// Rating integers stored on reviews (ts-fsrs `Rating`, without `Manual`).
const RATING_AGAIN: i32 = 1;
const RATING_HARD: i32 = 2;
const RATING_GOOD: i32 = 3;
const RATING_EASY: i32 = 4;

pub const MATURE_INTERVAL_DAYS: f64 = 21.0;
pub const FORECAST_DAYS: usize = 365;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct GetStatisticsData {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub deck_id: Option<String>,
    /// With `deck_id`, also counts every deck below it.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub with_subdecks: Option<bool>,
}

/// The review columns statistics read; `state` is the card's state before the grade.
#[derive(Debug, Clone, Copy)]
pub struct StatisticsReview {
    pub created_at: i64,
    pub state: i32,
    pub rating: i32,
    pub time: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsDay {
    /// Local calendar date the learning day starts on, `YYYY-MM-DD`.
    pub date: String,
    pub new: i64,
    pub learning: i64,
    pub relearning: i64,
    pub review: i64,
    pub again: i64,
    pub hard: i64,
    pub good: i64,
    pub easy: i64,
    pub new_again: i64,
    pub new_hard: i64,
    pub new_good: i64,
    pub new_easy: i64,
    pub learning_again: i64,
    pub learning_hard: i64,
    pub learning_good: i64,
    pub learning_easy: i64,
    pub relearning_again: i64,
    pub relearning_hard: i64,
    pub relearning_good: i64,
    pub relearning_easy: i64,
    /// Reviews of cards in review state graded Again; retention counts the other review-state reviews as recalled.
    pub review_again: i64,
    pub review_hard: i64,
    pub review_good: i64,
    pub review_easy: i64,
    /// Summed time spent, in milliseconds.
    pub time: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsCards {
    pub new: i64,
    pub learning: i64,
    pub relearning: i64,
    pub review: i64,
    /// Review cards scheduled less than `MATURE_INTERVAL_DAYS` apart.
    pub young: i64,
    pub mature: i64,
    /// Suspended cards, whatever their state; the other counts leave them out.
    pub suspended: i64,
}

/// The reviews of one local hour of the day within one learning day.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsHour {
    /// The learning day, named as `StatisticsDay::date`.
    pub date: String,
    /// Local hour of the day, 0 to 23; a repeated hour at a daylight saving change counts as one.
    pub hour: i64,
    pub reviews: i64,
    /// Reviews of cards in review state, and those of them graded Again, as `StatisticsDay` counts them.
    pub review: i64,
    pub review_again: i64,
}

/// The cards created on one learning day that still exist.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsAddedDay {
    pub date: String,
    pub count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsForecastDay {
    pub date: String,
    pub count: i64,
}

/// A card in review state with its memory state, which the distributions bin and compute retrievability from.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsReviewCard {
    pub scheduled_days: f64,
    pub stability: f64,
    pub stability_fast: f64,
    pub difficulty: f64,
    #[serde(
        default,
        deserialize_with = "deserialize_optional_timestamp",
        serialize_with = "serialize_optional_timestamp"
    )]
    #[cfg_attr(feature = "ts", ts(type = "Date | null"))]
    pub last_reviewed_at: Option<i64>,
    /// The preset of the card's deck, one of `Statistics::algorithms`.
    pub algorithm_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StatisticsAlgorithm {
    pub id: String,
    pub weights: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Statistics {
    /// Today's learning day, named as `days` name theirs.
    pub today: String,
    /// Learning days with at least one review, oldest first, over all time.
    pub days: Vec<StatisticsDay>,
    /// Hours with at least one review, oldest first, over all time.
    pub hours: Vec<StatisticsHour>,
    /// Learning days with at least one card created, oldest first, over all time.
    pub added: Vec<StatisticsAddedDay>,
    pub cards: StatisticsCards,
    /// Learning days with cards coming due, from today over `FORECAST_DAYS` days; overdue cards count toward today.
    pub forecast: Vec<StatisticsForecastDay>,
    /// The preset retention every deck in scope shares, in percent; none for all decks or mixed presets.
    pub desired_retention: Option<f64>,
    /// Cards not new that were due before today's learning day started.
    pub overdue: i64,
    /// Cards in review state now, ordered by id.
    pub review_cards: Vec<StatisticsReviewCard>,
    /// The presets `review_cards` use, ordered by id.
    pub algorithms: Vec<StatisticsAlgorithm>,
}

struct LearningDay {
    date: String,
    from: i64,
    to: i64,
}

fn learning_day_at<Tz: TimeZone>(instant: i64, tz: &Tz, day_starts_at: &str) -> Result<LearningDay, AppError> {
    let at = DateTime::from_timestamp_millis(instant)
        .ok_or_else(|| AppError::new(error_codes::UNKNOWN, Some(format!("Invalid timestamp: {instant}"))))?
        .with_timezone(tz);
    let (from, to) = learning_day_range_at(at, day_starts_at)?;
    let date = DateTime::from_timestamp_millis(from)
        .expect("learning day start is a valid timestamp")
        .with_timezone(tz)
        .date_naive()
        .format("%Y-%m-%d")
        .to_string();
    Ok(LearningDay { date, from, to })
}

/// The date naming the learning day `now` falls in.
pub fn learning_day_date<Tz: TimeZone>(now: &DateTime<Tz>, day_starts_at: &str) -> Result<String, AppError> {
    Ok(learning_day_at(now.timestamp_millis(), &now.timezone(), day_starts_at)?.date)
}

/// Groups reviews by learning day. `reviews` must be ordered by `created_at`.
pub fn group_reviews_by_learning_day<Tz: TimeZone>(
    reviews: &[StatisticsReview],
    tz: &Tz,
    day_starts_at: &str,
) -> Result<Vec<StatisticsDay>, AppError> {
    let mut days: Vec<StatisticsDay> = Vec::new();
    let mut current: Option<LearningDay> = None;

    for review in reviews {
        // WHY: one window lookup per learning day, not per review; the window is exact across DST.
        let is_in_current = current
            .as_ref()
            .is_some_and(|day| review.created_at >= day.from && review.created_at < day.to);
        if !is_in_current {
            let day = learning_day_at(review.created_at, tz, day_starts_at)?;
            days.push(StatisticsDay {
                date: day.date.clone(),
                ..StatisticsDay::default()
            });
            current = Some(day);
        }
        let day = days.last_mut().expect("a day was pushed for this review");

        match review.state {
            s if s == CardState::New.as_i32() => day.new += 1,
            s if s == CardState::Learning.as_i32() => day.learning += 1,
            s if s == CardState::Relearning.as_i32() => day.relearning += 1,
            s if s == CardState::Review.as_i32() => day.review += 1,
            _ => {}
        }
        match review.rating {
            RATING_AGAIN => day.again += 1,
            RATING_HARD => day.hard += 1,
            RATING_GOOD => day.good += 1,
            RATING_EASY => day.easy += 1,
            _ => {}
        }
        if let Some(count) = state_grade_count(day, review.state, review.rating) {
            *count += 1;
        }
        day.time += review.time;
    }

    Ok(days)
}

/// Groups reviews by learning day and local hour. `reviews` must be ordered by `created_at`.
pub fn group_reviews_by_hour<Tz: TimeZone>(
    reviews: &[StatisticsReview],
    tz: &Tz,
    day_starts_at: &str,
) -> Result<Vec<StatisticsHour>, AppError> {
    let mut hours: Vec<StatisticsHour> = Vec::new();
    let mut current: Option<LearningDay> = None;

    for review in reviews {
        let is_in_current = current
            .as_ref()
            .is_some_and(|day| review.created_at >= day.from && review.created_at < day.to);
        if !is_in_current {
            current = Some(learning_day_at(review.created_at, tz, day_starts_at)?);
        }
        let date = &current.as_ref().expect("a learning day was set for this review").date;
        let hour = DateTime::from_timestamp_millis(review.created_at)
            .ok_or_else(|| {
                AppError::new(
                    error_codes::UNKNOWN,
                    Some(format!("Invalid timestamp: {}", review.created_at)),
                )
            })?
            .with_timezone(tz)
            .hour() as i64;

        // WHY: reviews come in time order, so a learning day's hours arrive in runs; a repeated hour at a daylight
        // saving change follows its first pass directly and joins its row.
        let is_same_hour = hours.last().is_some_and(|last| last.date == *date && last.hour == hour);
        if !is_same_hour {
            hours.push(StatisticsHour {
                date: date.clone(),
                hour,
                reviews: 0,
                review: 0,
                review_again: 0,
            });
        }
        let row = hours.last_mut().expect("a row was pushed for this hour");
        row.reviews += 1;
        if review.state == CardState::Review.as_i32() {
            row.review += 1;
            if review.rating == RATING_AGAIN {
                row.review_again += 1;
            }
        }
    }

    Ok(hours)
}

/// Counts created cards per learning day. `created_ats` must be in ascending order.
pub fn group_added_by_learning_day<Tz: TimeZone>(
    created_ats: &[i64],
    tz: &Tz,
    day_starts_at: &str,
) -> Result<Vec<StatisticsAddedDay>, AppError> {
    let mut added: Vec<StatisticsAddedDay> = Vec::new();
    let mut current: Option<LearningDay> = None;

    for &created_at in created_ats {
        let is_in_current = current
            .as_ref()
            .is_some_and(|day| created_at >= day.from && created_at < day.to);
        if !is_in_current {
            let day = learning_day_at(created_at, tz, day_starts_at)?;
            added.push(StatisticsAddedDay {
                date: day.date.clone(),
                count: 0,
            });
            current = Some(day);
        }
        added.last_mut().expect("a day was pushed for this card").count += 1;
    }

    Ok(added)
}

fn state_grade_count(day: &mut StatisticsDay, state: i32, rating: i32) -> Option<&mut i64> {
    let [again, hard, good, easy] = match state {
        s if s == CardState::New.as_i32() => [
            &mut day.new_again,
            &mut day.new_hard,
            &mut day.new_good,
            &mut day.new_easy,
        ],
        s if s == CardState::Learning.as_i32() => [
            &mut day.learning_again,
            &mut day.learning_hard,
            &mut day.learning_good,
            &mut day.learning_easy,
        ],
        s if s == CardState::Relearning.as_i32() => [
            &mut day.relearning_again,
            &mut day.relearning_hard,
            &mut day.relearning_good,
            &mut day.relearning_easy,
        ],
        s if s == CardState::Review.as_i32() => [
            &mut day.review_again,
            &mut day.review_hard,
            &mut day.review_good,
            &mut day.review_easy,
        ],
        _ => return None,
    };
    match rating {
        RATING_AGAIN => Some(again),
        RATING_HARD => Some(hard),
        RATING_GOOD => Some(good),
        RATING_EASY => Some(easy),
        _ => None,
    }
}

/// Counts due cards per learning day for `FORECAST_DAYS` days from `now`. Overdue cards count toward today.
pub fn forecast_by_learning_day<Tz: TimeZone>(
    due_ats: &[i64],
    now: DateTime<Tz>,
    day_starts_at: &str,
) -> Result<Vec<StatisticsForecastDay>, AppError> {
    let tz = now.timezone();
    let mut windows = Vec::with_capacity(FORECAST_DAYS);
    let mut day = learning_day_at(now.timestamp_millis(), &tz, day_starts_at)?;
    for _ in 0..FORECAST_DAYS {
        let next = day.to;
        windows.push(day);
        day = learning_day_at(next, &tz, day_starts_at)?;
    }

    let mut counts = vec![0_i64; FORECAST_DAYS];
    for &due_at in due_ats {
        if let Some(count) = counts.get_mut(windows.partition_point(|window| window.to <= due_at)) {
            *count += 1;
        }
    }

    Ok(windows
        .into_iter()
        .zip(counts)
        .filter(|(_, count)| *count > 0)
        .map(|(window, count)| StatisticsForecastDay {
            date: window.date,
            count,
        })
        .collect())
}

/// Counts the cards due before the learning day `now` falls in started.
pub fn count_overdue<Tz: TimeZone>(due_ats: &[i64], now: &DateTime<Tz>, day_starts_at: &str) -> Result<i64, AppError> {
    let today = learning_day_at(now.timestamp_millis(), &now.timezone(), day_starts_at)?;
    Ok(due_ats.iter().filter(|&&due_at| due_at < today.from).count() as i64)
}

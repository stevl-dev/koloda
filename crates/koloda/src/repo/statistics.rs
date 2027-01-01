//! Statistics SQL — mirrors `@koloda/db-sqlite` `lib/statistics.ts`.
//!
//! SQL only. Grouping into learning days lives in `domain/statistics`.

use chrono::Local;
use rusqlite::params;

use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::domain::cards::CardState;
use crate::domain::statistics::{
    count_overdue, forecast_by_learning_day, group_added_by_learning_day, group_reviews_by_hour,
    group_reviews_by_learning_day, learning_day_date, GetStatisticsData, Statistics, StatisticsAlgorithm,
    StatisticsCards, StatisticsReview, StatisticsReviewCard, FORECAST_DAYS, MATURE_INTERVAL_DAYS,
};
use crate::repo::reviews::get_learning_settings;
use crate::repo::{algorithms, decks, fsrs_sql};

const DAY_MS: i64 = 86_400_000;

pub fn get_statistics(db: &Database, data: GetStatisticsData) -> Result<Statistics, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        let learning_settings = get_learning_settings(db)?;
        let now = Local::now();

        let (scope, reviews, cards, due_ats, review_cards, created_ats) = db.with_conn(|conn| {
            // WHY: one JSON array of the decks in scope, or null for all decks, keeps each query's filter one parameter.
            let scope = match data.deck_id.as_deref() {
                None => None,
                Some(id) if data.with_subdecks == Some(true) => Some(decks::subtree_ids(conn, id)?),
                Some(id) => Some(vec![id.to_string()]),
            };
            let deck_id = scope
                .as_ref()
                .map(serde_json::to_string)
                .transpose()
                .map_err(AppError::from)?;

            let mut stmt = conn.prepare(
                r#"
                SELECT r.created_at, r.state, r.rating, r.time
                FROM reviews r
                JOIN cards c ON c.id = r.card_id
                WHERE r.is_ignored = 0
                  AND (?1 IS NULL OR c.deck_id IN (SELECT value FROM json_each(?1)))
                ORDER BY r.created_at, r.id
                "#,
            )?;
            let reviews = stmt
                .query_map(params![deck_id.as_deref()], |row| {
                    Ok(StatisticsReview {
                        created_at: row.get(0)?,
                        state: row.get(1)?,
                        rating: row.get(2)?,
                        time: row.get(3)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            let cards = conn.query_row(
                &format!(
                    r#"
                    SELECT
                        COUNT(*) FILTER (WHERE {new} AND is_suspended = 0) AS new,
                        COUNT(*) FILTER (WHERE {learning} AND is_suspended = 0) AS learning,
                        COUNT(*) FILTER (WHERE {relearning} AND is_suspended = 0) AS relearning,
                        COUNT(*) FILTER (WHERE {review} AND is_suspended = 0) AS review,
                        COUNT(*) FILTER (WHERE {review} AND is_suspended = 0 AND scheduled_days < ?2) AS young,
                        COUNT(*) FILTER (WHERE {review} AND is_suspended = 0 AND scheduled_days >= ?2) AS mature,
                        COUNT(*) FILTER (WHERE is_suspended = 1) AS suspended
                    FROM cards
                    WHERE (?1 IS NULL OR deck_id IN (SELECT value FROM json_each(?1)))
                    "#,
                    new = fsrs_sql::eq_new("state"),
                    learning = fsrs_sql::eq_state("state", CardState::Learning),
                    relearning = fsrs_sql::eq_state("state", CardState::Relearning),
                    review = fsrs_sql::eq_review("state"),
                ),
                params![deck_id.as_deref(), MATURE_INTERVAL_DAYS],
                |row| {
                    Ok(StatisticsCards {
                        new: row.get(0)?,
                        learning: row.get(1)?,
                        relearning: row.get(2)?,
                        review: row.get(3)?,
                        young: row.get(4)?,
                        mature: row.get(5)?,
                        suspended: row.get(6)?,
                    })
                },
            )?;

            // WHY: a bound past the last forecast day keeps the read small; the domain drops what falls after it.
            let due_before = now.timestamp_millis() + (FORECAST_DAYS as i64 + 2) * DAY_MS;
            let mut stmt = conn.prepare(&format!(
                r#"
                SELECT due_at
                FROM cards
                WHERE NOT ({new})
                  AND is_suspended = 0
                  AND due_at IS NOT NULL
                  AND due_at < ?2
                  AND (?1 IS NULL OR deck_id IN (SELECT value FROM json_each(?1)))
                "#,
                new = fsrs_sql::eq_new("state"),
            ))?;
            let due_ats = stmt
                .query_map(params![deck_id.as_deref(), due_before], |row| row.get::<_, i64>(0))?
                .collect::<Result<Vec<_>, _>>()?;

            let mut stmt = conn.prepare(&format!(
                r#"
                SELECT c.scheduled_days, c.stability, c.stability_fast, c.difficulty, c.last_reviewed_at, d.algorithm_id
                FROM cards c
                JOIN decks d ON d.id = c.deck_id
                WHERE {review}
                  AND c.is_suspended = 0
                  AND (?1 IS NULL OR c.deck_id IN (SELECT value FROM json_each(?1)))
                ORDER BY c.entry_id, c.created_at, c.id
                "#,
                review = fsrs_sql::eq_review("c.state"),
            ))?;
            let review_cards = stmt
                .query_map(params![deck_id.as_deref()], |row| {
                    Ok(StatisticsReviewCard {
                        scheduled_days: row.get(0)?,
                        stability: row.get(1)?,
                        stability_fast: row.get(2)?,
                        difficulty: row.get(3)?,
                        last_reviewed_at: row.get(4)?,
                        algorithm_id: row.get(5)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            let mut stmt = conn.prepare(
                r#"
                SELECT created_at
                FROM cards
                WHERE (?1 IS NULL OR deck_id IN (SELECT value FROM json_each(?1)))
                ORDER BY created_at
                "#,
            )?;
            let created_ats = stmt
                .query_map(params![deck_id.as_deref()], |row| row.get::<_, i64>(0))?
                .collect::<Result<Vec<_>, _>>()?;

            Ok((scope, reviews, cards, due_ats, review_cards, created_ats))
        })?;

        let days = group_reviews_by_learning_day(&reviews, &Local, &learning_settings.day_starts_at)?;
        let hours = group_reviews_by_hour(&reviews, &Local, &learning_settings.day_starts_at)?;
        let added = group_added_by_learning_day(&created_ats, &Local, &learning_settings.day_starts_at)?;
        let today = learning_day_date(&now, &learning_settings.day_starts_at)?;
        let overdue = count_overdue(&due_ats, &now, &learning_settings.day_starts_at)?;
        let forecast = forecast_by_learning_day(&due_ats, now, &learning_settings.day_starts_at)?;
        // WHY: one figure is meaningful only when every deck in scope aims for it; All decks never shows one.
        let desired_retention = match scope {
            Some(ids) => {
                let mut algorithm_ids = Vec::with_capacity(ids.len());
                for id in &ids {
                    if let Some(deck) = decks::get_deck(db, id)? {
                        algorithm_ids.push(deck.algorithm_id);
                    }
                }
                algorithm_ids.sort_unstable();
                algorithm_ids.dedup();
                match algorithm_ids.as_slice() {
                    [id] => algorithms::get_algorithm(db, id)?.map(|a| a.content.retention),
                    _ => None,
                }
            }
            None => None,
        };
        let mut algorithm_ids: Vec<&str> = review_cards.iter().map(|card| card.algorithm_id.as_str()).collect();
        algorithm_ids.sort_unstable();
        algorithm_ids.dedup();
        let mut algorithms = Vec::with_capacity(algorithm_ids.len());
        for id in algorithm_ids {
            if let Some(algorithm) = algorithms::get_algorithm(db, id)? {
                algorithms.push(StatisticsAlgorithm {
                    id: algorithm.id,
                    weights: algorithm.content.weights,
                });
            }
        }

        Ok(Statistics {
            today,
            days,
            hours,
            added,
            cards,
            forecast,
            desired_retention,
            overdue,
            review_cards,
            algorithms,
        })
    })
}

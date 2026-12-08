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
        let deck_id = data.deck_id.as_deref();
        let now = Local::now();

        let (reviews, cards, due_ats, review_cards, created_ats) = db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                r#"
                SELECT r.created_at, r.state, r.rating, r.time
                FROM reviews r
                JOIN cards c ON c.id = r.card_id
                WHERE r.is_ignored = 0
                  AND (?1 IS NULL OR c.deck_id = ?1)
                ORDER BY r.created_at, r.id
                "#,
            )?;
            let reviews = stmt
                .query_map(params![deck_id], |row| {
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
                        COUNT(*) FILTER (WHERE {new}) AS new,
                        COUNT(*) FILTER (WHERE {learning}) AS learning,
                        COUNT(*) FILTER (WHERE {relearning}) AS relearning,
                        COUNT(*) FILTER (WHERE {review}) AS review,
                        COUNT(*) FILTER (WHERE {review} AND scheduled_days < ?2) AS young,
                        COUNT(*) FILTER (WHERE {review} AND scheduled_days >= ?2) AS mature
                    FROM cards
                    WHERE (?1 IS NULL OR deck_id = ?1)
                    "#,
                    new = fsrs_sql::eq_new("state"),
                    learning = fsrs_sql::eq_state("state", CardState::Learning),
                    relearning = fsrs_sql::eq_state("state", CardState::Relearning),
                    review = fsrs_sql::eq_review("state"),
                ),
                params![deck_id, MATURE_INTERVAL_DAYS],
                |row| {
                    Ok(StatisticsCards {
                        new: row.get(0)?,
                        learning: row.get(1)?,
                        relearning: row.get(2)?,
                        review: row.get(3)?,
                        young: row.get(4)?,
                        mature: row.get(5)?,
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
                  AND due_at IS NOT NULL
                  AND due_at < ?2
                  AND (?1 IS NULL OR deck_id = ?1)
                "#,
                new = fsrs_sql::eq_new("state"),
            ))?;
            let due_ats = stmt
                .query_map(params![deck_id, due_before], |row| row.get::<_, i64>(0))?
                .collect::<Result<Vec<_>, _>>()?;

            let mut stmt = conn.prepare(&format!(
                r#"
                SELECT c.scheduled_days, c.stability, c.stability_fast, c.difficulty, c.last_reviewed_at, d.algorithm_id
                FROM cards c
                JOIN decks d ON d.id = c.deck_id
                WHERE {review}
                  AND (?1 IS NULL OR c.deck_id = ?1)
                ORDER BY c.id
                "#,
                review = fsrs_sql::eq_review("c.state"),
            ))?;
            let review_cards = stmt
                .query_map(params![deck_id], |row| {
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
                WHERE (?1 IS NULL OR deck_id = ?1)
                ORDER BY created_at
                "#,
            )?;
            let created_ats = stmt
                .query_map(params![deck_id], |row| row.get::<_, i64>(0))?
                .collect::<Result<Vec<_>, _>>()?;

            Ok((reviews, cards, due_ats, review_cards, created_ats))
        })?;

        let days = group_reviews_by_learning_day(&reviews, &Local, &learning_settings.day_starts_at)?;
        let hours = group_reviews_by_hour(&reviews, &Local, &learning_settings.day_starts_at)?;
        let added = group_added_by_learning_day(&created_ats, &Local, &learning_settings.day_starts_at)?;
        let today = learning_day_date(&now, &learning_settings.day_starts_at)?;
        let overdue = count_overdue(&due_ats, &now, &learning_settings.day_starts_at)?;
        let forecast = forecast_by_learning_day(&due_ats, now, &learning_settings.day_starts_at)?;
        let desired_retention = match deck_id {
            Some(id) => match decks::get_deck(db, id)? {
                Some(deck) => algorithms::get_algorithm(db, &deck.algorithm_id)?.map(|a| a.content.retention),
                None => None,
            },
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

//! Reads what FSRS weight optimization learns from. Rust-only, like `domain/optimizer`.

use rusqlite::{params, Connection, OptionalExtension};

use crate::app::db::{parse_json_column, Database};
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::domain::algorithms_fsrs::AlgorithmFSRS;
use crate::domain::optimizer::{OptimizationInput, ReviewRecord};

/// The algorithm's saved parameters and every review of the cards in decks that use it now.
pub fn get_optimization_input(db: &Database, algorithm_id: &str) -> Result<OptimizationInput, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let content = conn
                .query_row(
                    "SELECT content FROM algorithms WHERE id = ?1",
                    params![algorithm_id],
                    |row| {
                        let content: String = row.get(0)?;
                        parse_json_column::<AlgorithmFSRS>(0, &content)
                    },
                )
                .optional()?
                .ok_or_else(|| {
                    AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_OPTIMIZE_ALGORITHM,
                        Some(format!("Algorithm id: {}", algorithm_id)),
                    )
                })?;

            let reviews = algorithm_reviews(conn, algorithm_id)?;

            Ok(OptimizationInput { content, reviews })
        })
    })
}

/// Every non-ignored review of the cards in decks that use the algorithm now, in no order.
pub(crate) fn algorithm_reviews(conn: &Connection, algorithm_id: &str) -> Result<Vec<ReviewRecord>, AppError> {
    review_records(
        conn,
        "JOIN decks d ON d.id = c.deck_id WHERE d.algorithm_id = ?1",
        algorithm_id,
    )
}

/// Every non-ignored review of the deck's own cards, not its subdecks', in no order.
pub(crate) fn deck_reviews(conn: &Connection, deck_id: &str) -> Result<Vec<ReviewRecord>, AppError> {
    review_records(conn, "WHERE c.deck_id = ?1", deck_id)
}

fn review_records(conn: &Connection, scope: &str, id: &str) -> Result<Vec<ReviewRecord>, AppError> {
    let mut statement = conn.prepare(&format!(
        r#"
        SELECT r.id, r.card_id, r.rating, r.state, r.reviewed_at
        FROM reviews r
        JOIN cards c ON c.id = r.card_id
        {scope} AND r.is_ignored = 0
        "#
    ))?;
    let reviews = statement
        .query_map(params![id], |row| {
            Ok(ReviewRecord {
                id: row.get(0)?,
                card_id: row.get(1)?,
                rating: row.get(2)?,
                state: row.get(3)?,
                reviewed_at: row.get(4)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(reviews)
}

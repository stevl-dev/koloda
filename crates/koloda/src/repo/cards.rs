//! Card SQL — mirrors `@koloda/db-sqlite` `lib/cards.ts`.
//!
//! A card is an entry studied through one layout; its reads join the entry's deck, template, and content. Entries
//! add, edit, and delete cards (`repo/entries`); this module reads them and resets their progress.

use koloda_sync_proto::payload::{self as wire, InitialProductTs, Payload};
use rusqlite::{params, Connection, OptionalExtension};

use crate::app::db::{parse_json_column, Database};
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::get_current_timestamp;
use crate::domain::cards::{Card, CardCount, CardState, ResetCardProgressData, ResetCardsProgressData};
use crate::domain::entries::EntryContent;
use std::collections::HashSet;

use crate::repo::fsrs_sql;
use crate::repo::sync::capture::Capture;

/// The columns `get_card_row` reads, from `cards c` joined to its entry `e`.
pub(crate) const CARD_COLUMNS: &str = r#"
    c.id, c.entry_id, c.layout_id, e.deck_id, e.template_id, e.content, e.tags, c.state, c.due_at, c.stability,
    c.stability_fast, c.difficulty, c.scheduled_days, c.learning_steps, c.reps, c.lapses, c.last_reviewed_at,
    c.created_at, e.updated_at, c.cloze_number
"#;

pub(crate) const CARDS_WITH_ENTRIES: &str = "cards c JOIN entries e ON e.id = c.entry_id";

pub fn get_card_row(row: &rusqlite::Row<'_>) -> Result<Card, rusqlite::Error> {
    let content_str: String = row.get(5)?;
    let content: EntryContent = parse_json_column(5, &content_str)?;
    let tags_str: String = row.get(6)?;
    let tags: Vec<String> = parse_json_column(6, &tags_str)?;

    Ok(Card {
        id: row.get(0)?,
        entry_id: row.get(1)?,
        layout_id: row.get(2)?,
        deck_id: row.get(3)?,
        template_id: row.get(4)?,
        content,
        tags,
        state: row.get(7)?,
        due_at: row.get(8)?,
        stability: row.get(9)?,
        stability_fast: row.get(10)?,
        difficulty: row.get(11)?,
        scheduled_days: row.get(12)?,
        learning_steps: row.get(13)?,
        reps: row.get(14)?,
        lapses: row.get(15)?,
        last_reviewed_at: row.get(16)?,
        created_at: row.get(17)?,
        updated_at: row.get(18)?,
        cloze_number: row.get(19)?,
    })
}

/// The cards of deck `deck_id`, and with `with_subdecks` those of every deck below it, oldest entry first and each
/// entry's cards together.
pub fn get_cards(db: &Database, deck_id: &str, with_subdecks: bool) -> Result<Vec<Card>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let (with, scope) = crate::repo::decks::deck_scope_sql("c.deck_id", with_subdecks);
            let mut stmt = conn.prepare(&format!(
                r#"
                {with}
                SELECT {CARD_COLUMNS}
                FROM {CARDS_WITH_ENTRIES}
                WHERE {scope}
                ORDER BY e.created_at, e.id, c.created_at, c.id
                "#,
            ))?;

            let cards = stmt
                .query_map(params![deck_id], get_card_row)?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(cards)
        })
    })
}

pub fn get_card_counts(db: &Database) -> Result<Vec<CardCount>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let mut stmt =
                conn.prepare("SELECT deck_id, COUNT(*), COUNT(DISTINCT entry_id) FROM cards GROUP BY deck_id")?;

            let counts = stmt
                .query_map([], |row| {
                    Ok(CardCount {
                        deck_id: row.get(0)?,
                        count: row.get(1)?,
                        entry_count: row.get(2)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(counts)
        })
    })
}

pub fn get_card(db: &Database, id: &str) -> Result<Option<Card>, AppError> {
    throw_known_error(error_codes::DB_GET, || db.with_conn(|conn| select_card(conn, id)))
}

pub(crate) fn select_card(conn: &Connection, id: &str) -> Result<Option<Card>, AppError> {
    conn.query_row(
        &format!("SELECT {CARD_COLUMNS} FROM {CARDS_WITH_ENTRIES} WHERE c.id = ?1 LIMIT 1"),
        params![id],
        get_card_row,
    )
    .optional()
    .map_err(AppError::from)
}

pub(crate) fn scheduling_payload(card: &Card) -> wire::CardScheduling {
    wire::CardScheduling {
        state: i64::from(card.state),
        due_at: card.due_at,
        stability: card.stability,
        stability_fast: card.stability_fast,
        difficulty: card.difficulty,
        scheduled_days: card.scheduled_days,
        learning_steps: i64::from(card.learning_steps),
        reps: i64::from(card.reps),
        lapses: i64::from(card.lapses),
        last_reviewed_at: card.last_reviewed_at,
    }
}

// INVARIANT: a create carries the stored row's current values. No card group contributes to `updated_at`, which is
// the entry's, so a card create has no floor (crates/koloda-sync-proto/PROTOCOL.md, `updated_at`).
pub(crate) fn create_payload(conn: &Connection, id: &str) -> Result<Payload, AppError> {
    let card = select_card(conn, id)?.ok_or_else(|| AppError::new(error_codes::DB_GET, None))?;

    Ok(Payload::CardCreate(wire::CardCreate {
        scheduling: scheduling_payload(&card),
        entry_id: card.entry_id,
        layout_id: card.layout_id,
        cloze_number: card.cloze_number,
        created_at: card.created_at,
        initial_product_ts: InitialProductTs::new(),
        legacy_product_ts_floor: None,
    }))
}

pub fn reset_card_progress(db: &Database, data: ResetCardProgressData) -> Result<Card, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        let card = get_card(db, &data.id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_CARDS_RESET_CARD,
                Some(format!("Card id: {}", data.id)),
            )
        })?;
        let now = get_current_timestamp()?;

        db.with_transaction(|tx| {
            let mut capture = Capture::begin(tx)?;
            reset_card(&mut capture, tx, &data.id, &card.entry_id, now)
        })?;

        get_card(db, &data.id)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

// WHY: the engine's batch, which a thousand cards fill with two envelopes each. Counted in envelopes, not cards: while
// backfill runs, a card brings its own create and its entry's create and tags too, and a thousand cards would not fit
// one push. A card's pair is never split: both go through the same `Capture`.
const RESET_COHORT_ENVELOPES: usize = 2_000;

pub fn reset_cards_progress(db: &Database, data: ResetCardsProgressData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        let now = get_current_timestamp()?;

        // INVARIANT: one transaction, so the reset stays whole on this device. It may take several cohorts, so
        // another device may show part of it until its next pull (PROTOCOL.md, Cohorts).
        db.with_transaction(|tx| {
            let mut capture = Capture::begin(tx)?;
            for (id, entry_id) in graded_cards(tx, &data.ids)? {
                if capture.cohort_items() >= RESET_COHORT_ENVELOPES {
                    capture = Capture::begin(tx)?;
                }
                reset_card(&mut capture, tx, &id, &entry_id, now)?;
            }

            Ok(())
        })
    })
}

// INVARIANT: a missing or New card is skipped, not an error, so a selection gone stale on another device still
// resets the rest (CARDS.md, Resetting Progress).
fn graded_cards(conn: &Connection, ids: &[String]) -> Result<Vec<(String, String)>, AppError> {
    let mut statement = conn.prepare(&format!(
        "SELECT entry_id FROM cards WHERE id = ?1 AND NOT ({is_new})",
        is_new = fsrs_sql::eq_new("state"),
    ))?;
    let mut seen = HashSet::new();
    let mut graded = Vec::new();
    for id in ids {
        if !seen.insert(id.as_str()) {
            continue;
        }
        let entry_id: Option<String> = statement.query_row(params![id], |row| row.get(0)).optional()?;
        if let Some(entry_id) = entry_id {
            graded.push((id.clone(), entry_id));
        }
    }
    Ok(graded)
}

fn reset_card(
    capture: &mut Capture<'_>,
    conn: &Connection,
    id: &str,
    entry_id: &str,
    now: i64,
) -> Result<(), AppError> {
    capture.forget_card_reviews(id)?;
    conn.execute("DELETE FROM reviews WHERE card_id = ?1", params![id])?;

    conn.execute(
        &format!(
            r#"
        UPDATE cards
        SET {reset_to_new}, due_at = NULL, stability = 0, stability_fast = 0, difficulty = 0,
            scheduled_days = 0, learning_steps = 0, reps = 0, lapses = 0,
            last_reviewed_at = NULL
        WHERE id = ?1
        "#,
            reset_to_new = fsrs_sql::eq_state("state", CardState::New),
        ),
        params![id],
    )?;

    // INVARIANT: reset publishes `cards.reset` and blank `cards.scheduling` in one commit, at one stamp
    // (crates/koloda-sync-proto/PROTOCOL.md, Reset progress).
    let reset = select_card(conn, id)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))?;
    capture.write(
        id,
        Some(entry_id),
        &Payload::CardReset(wire::CardReset { wall_ms: now }),
    )?;
    capture.write(id, Some(entry_id), &Payload::CardScheduling(scheduling_payload(&reset)))?;

    Ok(())
}

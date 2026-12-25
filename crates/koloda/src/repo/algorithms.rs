//! Algorithm SQL — mirrors `@koloda/db-sqlite` `lib/algorithms.ts`.
//!
//! SQL, plus each write's sync capture of the field groups it changed. Validation lives in `domain/algorithms`.

use std::collections::BTreeSet;

use koloda_sync_proto::payload::{self as wire, InitialProductTs, Payload};
use koloda_sync_proto::registry::Kind;
use rusqlite::{params, Connection, OptionalExtension};

use crate::app::db::{parse_json_column, Database};
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::{get_current_timestamp, minted_uuidv7};
use crate::domain::algorithms::{
    Algorithm, AlgorithmDeck, AlgorithmRevisionActor, CloneAlgorithmData, DeleteAlgorithmData, InsertAlgorithmData,
    UpdateAlgorithmData,
};
use crate::domain::algorithms_fsrs::AlgorithmFSRS;
use crate::domain::cards::Card;
use crate::domain::common::{normalize_optional_notes, normalize_required_title};
use crate::domain::optimizer::{replay_card_memories, ApplyAlgorithmOptimizationData, ReviewRecord};
use crate::domain::reschedule::{RescheduleCard, Rescheduler};
use crate::repo::cards::{scheduling_payload, select_card};
use crate::repo::fsrs_sql;
use crate::repo::optimizer::{algorithm_reviews, deck_reviews};
use crate::repo::settings;
use crate::repo::sync::capture::Capture;

fn get_algorithm_row(row: &rusqlite::Row<'_>) -> Result<Algorithm, rusqlite::Error> {
    let content_str: String = row.get(2)?;
    let content: AlgorithmFSRS = parse_json_column(2, &content_str)?;

    Ok(Algorithm {
        id: row.get(0)?,
        title: row.get(1)?,
        content,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        notes: row.get(5)?,
    })
}

fn get_algorithm_deck_row(row: &rusqlite::Row<'_>) -> Result<AlgorithmDeck, rusqlite::Error> {
    Ok(AlgorithmDeck {
        id: row.get(0)?,
        title: row.get(1)?,
    })
}

pub fn get_algorithms(db: &Database) -> Result<Vec<Algorithm>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                r#"
                SELECT id, title, content, created_at, updated_at, notes
                FROM algorithms
                ORDER BY created_at
                "#,
            )?;

            let algorithms = stmt.query_map([], get_algorithm_row)?.collect::<Result<Vec<_>, _>>()?;

            Ok(algorithms)
        })
    })
}

pub fn get_algorithm(db: &Database, id: &str) -> Result<Option<Algorithm>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            conn.query_row(
                r#"
                SELECT id, title, content, created_at, updated_at, notes
                FROM algorithms
                WHERE id = ?1
                LIMIT 1
                "#,
                params![id],
                get_algorithm_row,
            )
            .optional()
            .map_err(AppError::from)
        })
    })
}

pub fn add_algorithm(db: &Database, data: InsertAlgorithmData) -> Result<Algorithm, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        data.validate()?;
        let now = get_current_timestamp()?;

        let id = db.with_transaction(|tx| insert_algorithm(tx, &data, now, None))?;

        get_algorithm(db, &id)?.ok_or_else(|| AppError::new(error_codes::DB_ADD, None))
    })
}

pub(crate) fn oldest_algorithm_id(conn: &Connection) -> Result<Option<String>, AppError> {
    conn.query_row("SELECT id FROM algorithms ORDER BY created_at ASC LIMIT 1", [], |row| {
        row.get(0)
    })
    .optional()
    .map_err(AppError::from)
}

pub(crate) fn insert_algorithm(
    conn: &Connection,
    data: &InsertAlgorithmData,
    now: i64,
    id: Option<&str>,
) -> Result<String, AppError> {
    let id = minted_uuidv7(id);
    let content = serde_json::to_string(&data.content)?;
    let title = normalize_required_title(&data.title);
    conn.execute(
        r#"
        INSERT INTO algorithms (id, title, content, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, NULL)
        "#,
        params![id, title, content, now],
    )?;
    let revision = insert_algorithm_revision(conn, &id, &content, AlgorithmRevisionActor::User, now)?;

    let mut capture = Capture::begin(conn)?;
    capture.write(&id, None, &create_payload(conn, &id)?)?;
    capture.write(&revision.id, None, &Payload::AlgorithmRevision(revision.payload))?;

    Ok(id)
}

// INVARIANT: a create carries the stored row's current values. A legacy `updated_at` cannot be attributed to a
// group, so it travels only as the create's floor (crates/koloda-sync-proto/PROTOCOL.md, `updated_at`).
pub(crate) fn create_payload(conn: &Connection, id: &str) -> Result<Payload, AppError> {
    conn.query_row(
        "SELECT title, notes, content, created_at, updated_at FROM algorithms WHERE id = ?1",
        params![id],
        |row| {
            Ok(Payload::AlgorithmCreate(wire::DocumentCreate {
                title: row.get(0)?,
                notes: row.get(1)?,
                content: row.get(2)?,
                created_at: row.get(3)?,
                initial_product_ts: InitialProductTs::new(),
                legacy_product_ts_floor: row.get(4)?,
            }))
        },
    )
    .map_err(AppError::from)
}

pub(crate) fn revision_payload(conn: &Connection, id: &str) -> Result<wire::AlgorithmRevision, AppError> {
    conn.query_row(
        "SELECT algorithm_id, content, actor, created_at FROM algorithm_revisions WHERE id = ?1",
        params![id],
        |row| {
            Ok(wire::AlgorithmRevision {
                algorithm_id: row.get(0)?,
                content: row.get(1)?,
                actor: row.get(2)?,
                created_at: row.get(3)?,
            })
        },
    )
    .map_err(AppError::from)
}

struct InsertedRevision {
    id: String,
    payload: wire::AlgorithmRevision,
}

fn insert_algorithm_revision(
    conn: &Connection,
    algorithm_id: &str,
    content: &str,
    actor: AlgorithmRevisionActor,
    now: i64,
) -> Result<InsertedRevision, AppError> {
    let id = minted_uuidv7(None);
    let actor = serde_json::to_string(&actor)?;
    conn.execute(
        r#"
        INSERT INTO algorithm_revisions (id, algorithm_id, content, actor, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5)
        "#,
        params![id, algorithm_id, content, actor, now],
    )?;

    let payload = revision_payload(conn, &id)?;
    Ok(InsertedRevision { id, payload })
}

pub fn update_algorithm(db: &Database, data: UpdateAlgorithmData) -> Result<Algorithm, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        data.values.validate()?;

        let now = get_current_timestamp()?;
        let title = normalize_required_title(&data.values.title);
        let notes = normalize_optional_notes(data.values.notes.clone());

        db.with_transaction(|tx| {
            let (existing_title, existing_notes, existing_content) = tx
                .query_row(
                    "SELECT title, notes, content FROM algorithms WHERE id = ?1",
                    params![data.id],
                    |row| {
                        let content_str: String = row.get(2)?;
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, Option<String>>(1)?,
                            parse_json_column::<AlgorithmFSRS>(2, &content_str)?,
                        ))
                    },
                )
                .optional()?
                .ok_or_else(|| {
                    AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_UPDATE_ALGORITHM,
                        Some(format!("Algorithm id: {}", data.id)),
                    )
                })?;

            let title_changed = existing_title != title;
            let notes_changed = existing_notes != notes;
            let content_changed = existing_content != data.values.content;
            // INVARIANT: a save with nothing changed writes nothing. Sync derives `updated_at` from the field groups
            // (PROTOCOL.md, `updated_at`), so moving it without a captured change would show a time no other device has.
            if !(title_changed || notes_changed || content_changed) {
                return Ok(());
            }
            let content = serde_json::to_string(&data.values.content)?;
            tx.execute(
                r#"
                UPDATE algorithms
                SET
                    title = ?1,
                    content = ?2,
                    notes = ?3,
                    updated_at = ?4
                WHERE id = ?5
                "#,
                params![title, content, notes, now, data.id],
            )?;
            // INVARIANT: new weights recompute the memory of the algorithm's cards, as applying optimized weights
            // does, so later grades and a reschedule build on memory these weights fit (FSRS-OPTIMIZER.md).
            // WHY: the TS twin does not; the web demo has no replay (docs/decisions/APP-ROLES.md).
            let recomputed = if existing_content.weights == data.values.content.weights {
                Vec::new()
            } else {
                let changed = replay_algorithm_memories(tx, &data.id, &data.values.content.weights)?;
                select_cards(tx, &changed)?
            };
            let updated_at = Some(now);
            let mut capture = Capture::begin(tx)?;
            if title_changed {
                capture.write(
                    &data.id,
                    None,
                    &Payload::AlgorithmTitle(wire::Title { title, updated_at }),
                )?;
            }
            if notes_changed {
                capture.write(
                    &data.id,
                    None,
                    &Payload::AlgorithmNotes(wire::Notes { notes, updated_at }),
                )?;
            }
            // WHY: title and notes are not parameters, so only a content change is a revision.
            // Twin of TS `updateAlgorithm`.
            if content_changed {
                let revision = insert_algorithm_revision(tx, &data.id, &content, AlgorithmRevisionActor::User, now)?;
                capture.write(
                    &data.id,
                    None,
                    &Payload::AlgorithmContent(wire::JsonContent { content, updated_at }),
                )?;
                capture.write(&revision.id, None, &Payload::AlgorithmRevision(revision.payload))?;
            }
            capture_card_cohorts(tx, &mut capture, &recomputed)?;

            Ok(())
        })?;

        get_algorithm(db, &data.id)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

// WHY: a push never splits a cohort, and a cohort past one push's caps is refused (PROTOCOL.md, Cohorts). A thousand
// cards, one envelope each, keep the first cohort's few algorithm envelopes inside the engine's 2,000-envelope batch.
pub(crate) const APPLY_COHORT_CARDS: usize = 1_000;

/// Replays the memory of the cards in the algorithm's decks with `weights` and stores it; returns the ids of the cards
/// whose memory moved.
fn replay_algorithm_memories(
    conn: &Connection,
    algorithm_id: &str,
    weights: &str,
) -> Result<BTreeSet<String>, AppError> {
    store_replayed_memories(conn, weights, &algorithm_reviews(conn, algorithm_id)?)
}

/// Replays the memory of the deck's own cards with the weights of the algorithm the deck uses now, and stores it;
/// returns the cards whose memory moved.
// INVARIANT: call it after the deck's algorithm pointer is written; a deck that changes algorithm keeps no memory
// fitted to the old weights (ALGORITHMS.md, What it is). Subdecks keep their own algorithm, so their cards stay.
// WHY: the TS twins of the writers that call it do not replay; the web demo has no replay (docs/decisions/APP-ROLES.md).
pub(crate) fn replay_deck_memories(conn: &Connection, deck_id: &str) -> Result<Vec<Card>, AppError> {
    let content = conn.query_row(
        "SELECT a.content FROM decks d JOIN algorithms a ON a.id = d.algorithm_id WHERE d.id = ?1",
        params![deck_id],
        |row| {
            let content: String = row.get(0)?;
            parse_json_column::<AlgorithmFSRS>(0, &content)
        },
    )?;
    let changed = store_replayed_memories(conn, &content.weights, &deck_reviews(conn, deck_id)?)?;
    select_cards(conn, &changed)
}

// WHY: the crate replays in f32 and ts-fsrs stores rounded f64, so the same memory from both is never exactly equal.
const MEMORY_TOLERANCE: f64 = 1e-3;

fn store_replayed_memories(
    conn: &Connection,
    weights: &str,
    reviews: &[ReviewRecord],
) -> Result<BTreeSet<String>, AppError> {
    let memories = replay_card_memories(weights, reviews)?;
    // INVARIANT: only the memory changes; `updated_at` stays, as a grade leaves it.
    // WHY: a card already holding the replayed memory is not rewritten, so it captures nothing to sync.
    let mut changed = BTreeSet::new();
    for (card_id, memory) in memories {
        let rows = conn.execute(
            r#"
            UPDATE cards SET stability = ?1, stability_fast = ?2, difficulty = ?3
            WHERE id = ?4 AND (
                abs(COALESCE(stability, 0) - ?1) > ?1 * ?5
                OR abs(COALESCE(stability_fast, 0) - ?2) > ?2 * ?5
                OR abs(COALESCE(difficulty, 0) - ?3) > ?3 * ?5
            )
            "#,
            params![
                memory.stability,
                memory.stability_fast,
                memory.difficulty,
                card_id,
                MEMORY_TOLERANCE
            ],
        )?;
        if rows > 0 {
            changed.insert(card_id);
        }
    }
    Ok(changed)
}

/// Captures each card's schedule, a thousand cards per cohort; the first thousand join `first`, which holds the
/// write's own groups.
pub(crate) fn capture_card_cohorts(conn: &Connection, first: &mut Capture<'_>, cards: &[Card]) -> Result<(), AppError> {
    let mut chunks = cards.chunks(APPLY_COHORT_CARDS);
    capture_card_schedules(first, chunks.next().unwrap_or_default())?;
    for chunk in chunks {
        let mut capture = Capture::begin(conn)?;
        capture_card_schedules(&mut capture, chunk)?;
    }
    Ok(())
}

fn capture_card_schedules(capture: &mut Capture<'_>, cards: &[Card]) -> Result<(), AppError> {
    for card in cards {
        capture.write(
            &card.id,
            Some(&card.entry_id),
            &Payload::CardScheduling(scheduling_payload(card)),
        )?;
    }
    Ok(())
}

/// Replaces only the weights, as a revision by the optimizer, and recomputes the memory of the cards that use them.
/// With `reschedule`, it also reschedules their review cards from that memory.
/// Rust-only; see `docs/decisions/FSRS-OPTIMIZER.md`.
pub fn apply_algorithm_optimization(
    db: &Database,
    data: ApplyAlgorithmOptimizationData,
) -> Result<Algorithm, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        let now = get_current_timestamp()?;

        db.with_transaction(|tx| {
            let stored = tx
                .query_row(
                    "SELECT content FROM algorithms WHERE id = ?1",
                    params![data.id],
                    |row| {
                        let content: String = row.get(0)?;
                        parse_json_column::<AlgorithmFSRS>(0, &content)
                    },
                )
                .optional()?
                .ok_or_else(|| {
                    AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_OPTIMIZE_ALGORITHM,
                        Some(format!("Algorithm id: {}", data.id)),
                    )
                })?;
            // INVARIANT: the weights were fitted for these parameters; any later change makes them stale.
            if stored != data.based_on {
                return Err(AppError::new(error_codes::ALGORITHMS_OPTIMIZER_STALE, None));
            }

            let new_content = AlgorithmFSRS {
                weights: data.weights.clone(),
                ..stored.clone()
            };
            new_content.validate()?;
            if new_content == stored {
                return Ok(());
            }

            let content = serde_json::to_string(&new_content)?;
            tx.execute(
                "UPDATE algorithms SET content = ?1, updated_at = ?2 WHERE id = ?3",
                params![content, now, data.id],
            )?;
            let revision = insert_algorithm_revision(tx, &data.id, &content, AlgorithmRevisionActor::Optimizer, now)?;

            let mut changed = replay_algorithm_memories(tx, &data.id, &new_content.weights)?;
            if data.reschedule {
                // INVARIANT: after the memory, so each due time comes from the memory the new weights give.
                changed.extend(reschedule_review_cards(tx, &data.id, &new_content, now)?);
            }
            let recomputed = select_cards(tx, &changed)?;

            // INVARIANT: one transaction, so the apply stays whole on this device. The weights and their revision go
            // in the first cohort, each thousand changed cards in one, so another device may show part of the
            // recompute until its next pull (PROTOCOL.md, Cohorts).
            let mut capture = Capture::begin(tx)?;
            capture.write(
                &data.id,
                None,
                &Payload::AlgorithmContent(wire::JsonContent {
                    content,
                    updated_at: Some(now),
                }),
            )?;
            capture.write(&revision.id, None, &Payload::AlgorithmRevision(revision.payload))?;
            capture_card_cohorts(tx, &mut capture, &recomputed)?;
            Ok(())
        })?;

        get_algorithm(db, &data.id)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

pub fn reschedule_algorithm_cards(db: &Database, id: &str) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        let now = get_current_timestamp()?;

        // INVARIANT: one transaction, so the reschedule stays whole on this device. Each thousand cards is its own
        // cohort, so another device may show part of it until its next pull (PROTOCOL.md, Cohorts).
        db.with_transaction(|tx| {
            let content = tx
                .query_row("SELECT content FROM algorithms WHERE id = ?1", params![id], |row| {
                    let content: String = row.get(0)?;
                    parse_json_column::<AlgorithmFSRS>(0, &content)
                })
                .optional()?
                .ok_or_else(|| {
                    AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_RESCHEDULE_ALGORITHM,
                        Some(format!("Algorithm id: {id}")),
                    )
                })?;
            let changed = reschedule_review_cards(tx, id, &content, now)?;
            for chunk in select_cards(tx, &changed)?.chunks(APPLY_COHORT_CARDS) {
                let mut capture = Capture::begin(tx)?;
                capture_card_schedules(&mut capture, chunk)?;
            }
            Ok(())
        })
    })
}

/// Sets the due time and scheduled days of every review card in decks that use the algorithm, from its memory;
/// returns the ids of the cards it changed.
///
/// INVARIANT: learning, relearning, and new cards keep their steps, and a card with no last review keeps its due time.
/// Reviews are not touched, and `updated_at` stays, as a grade leaves it.
fn reschedule_review_cards(
    conn: &Connection,
    algorithm_id: &str,
    content: &AlgorithmFSRS,
    now: i64,
) -> Result<BTreeSet<String>, AppError> {
    let rescheduler = Rescheduler::new(content)?;
    let mut statement = conn.prepare(&format!(
        r#"
        SELECT c.id, c.reps, c.stability, c.stability_fast, c.difficulty, c.last_reviewed_at
        FROM cards c
        JOIN decks d ON d.id = c.deck_id
        WHERE d.algorithm_id = ?1 AND {is_review} AND c.last_reviewed_at IS NOT NULL
        "#,
        is_review = fsrs_sql::eq_review("c.state"),
    ))?;
    let cards = statement
        .query_map(params![algorithm_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i32>(1)?,
                row.get::<_, Option<f64>>(2)?.unwrap_or_default(),
                row.get::<_, Option<f64>>(3)?.unwrap_or_default(),
                row.get::<_, Option<f64>>(4)?.unwrap_or_default(),
                row.get::<_, i64>(5)?,
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut changed = BTreeSet::new();
    for (id, reps, stability, stability_fast, difficulty, last_reviewed_at) in cards {
        let schedule = rescheduler.schedule(
            &RescheduleCard {
                id: &id,
                reps,
                stability,
                stability_fast,
                difficulty,
                last_reviewed_at,
            },
            now,
        );
        let rows = conn.execute(
            "UPDATE cards SET due_at = ?1, scheduled_days = ?2 WHERE id = ?3 AND (due_at IS NOT ?1 OR scheduled_days IS NOT ?2)",
            params![schedule.due_at, schedule.scheduled_days, id],
        )?;
        if rows > 0 {
            changed.insert(id);
        }
    }
    Ok(changed)
}

fn select_cards(conn: &Connection, ids: &BTreeSet<String>) -> Result<Vec<Card>, AppError> {
    let mut cards = Vec::with_capacity(ids.len());
    for id in ids {
        cards.extend(select_card(conn, id)?);
    }
    Ok(cards)
}

pub fn clone_algorithm(db: &Database, data: CloneAlgorithmData) -> Result<Algorithm, AppError> {
    throw_known_error(error_codes::DB_CLONE, || {
        let source = get_algorithm(db, &data.source_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_ALGORITHMS_CLONE_SOURCE,
                Some(format!("Algorithm id: {}", data.source_id)),
            )
        })?;

        let insert_data = InsertAlgorithmData {
            title: data.title,
            content: source.content,
        };

        add_algorithm(db, insert_data)
    })
}

pub fn delete_algorithm(db: &Database, data: DeleteAlgorithmData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_DELETE, || {
        db.with_transaction(|tx| {
            // INVARIANT: the learning default (LEARNING-SETTINGS.md §Defaults) and the last remaining
            // algorithm (ALGORITHMS.md §Deleting Algorithms) are not deletable. UI disable is a
            // convenience, not the enforcement — keep these guards ahead of the successor reassignment.
            let defaults = settings::learning_defaults(tx)?;
            if defaults.is_some_and(|d| d.algorithm == data.id) {
                return Err(AppError::new(error_codes::VALIDATION_ALGORITHMS_DELETE_DEFAULT, None));
            }

            let algorithm_count: i64 = tx.query_row("SELECT COUNT(*) FROM algorithms", [], |row| row.get(0))?;
            if algorithm_count <= 1 {
                return Err(AppError::new(error_codes::VALIDATION_ALGORITHMS_DELETE_LAST, None));
            }

            let mut capture = Capture::begin(tx)?;
            let mut successor: Option<String> = None;
            let mut replayed = Vec::new();
            let has_decks: bool = tx
                .query_row(
                    r#"
                SELECT COUNT(*) > 0
                FROM decks
                WHERE algorithm_id = ?1
                "#,
                    params![data.id],
                    |row| row.get(0),
                )
                .map_err(AppError::from)?;

            if has_decks {
                let successor_id = data.successor_id.ok_or_else(|| {
                    AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_DELETE_SUCCESSOR,
                        Some("Missing successor id".to_string()),
                    )
                })?;

                // WHY: self counts as a missing successor — reassigning the decks to the algorithm being
                // deleted would no-op and the delete would violate the decks FK. Twin of TS `deleteAlgorithm`.
                if successor_id == data.id {
                    return Err(AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_DELETE_SUCCESSOR,
                        Some(format!("Successor id: {}", successor_id)),
                    ));
                }

                let does_successor_exist: bool = tx
                    .query_row(
                        r#"
                    SELECT COUNT(*) > 0
                    FROM algorithms
                    WHERE id = ?1
                    "#,
                        params![successor_id],
                        |row| row.get(0),
                    )
                    .map_err(AppError::from)?;

                if !does_successor_exist {
                    return Err(AppError::new(
                        error_codes::NOT_FOUND_ALGORITHMS_DELETE_SUCCESSOR,
                        Some(format!("Successor id: {}", successor_id)),
                    ));
                }

                let reassigned: Vec<(String, Option<i64>)> = tx
                    .prepare("SELECT id, updated_at FROM decks WHERE algorithm_id = ?1")?
                    .query_map(params![data.id], |row| Ok((row.get(0)?, row.get(1)?)))?
                    .collect::<Result<_, _>>()?;

                tx.execute(
                    r#"
                UPDATE decks
                SET algorithm_id = ?1
                WHERE algorithm_id = ?2
                "#,
                    params![successor_id, data.id],
                )?;

                // WHY: the reassignment leaves `decks.updated_at` alone, so each pointer keeps the deck's
                // current product timestamp; it never raises the deck's `updated_at` on another device.
                for (deck_id, updated_at) in reassigned {
                    replayed.extend(replay_deck_memories(tx, &deck_id)?);
                    capture.write(
                        &deck_id,
                        None,
                        &Payload::DeckAlgorithm(wire::DeckAlgorithm {
                            algorithm_id: successor_id.clone(),
                            updated_at,
                        }),
                    )?;
                }
                successor = Some(successor_id);
            }

            let does_algorithm_exist: bool = tx.query_row(
                "SELECT COUNT(*) > 0 FROM algorithms WHERE id = ?1",
                params![data.id],
                |row| row.get(0),
            )?;
            if does_algorithm_exist {
                capture.delete(Kind::Algorithms, &data.id, None, successor.as_deref())?;
            }
            tx.execute("DELETE FROM algorithms WHERE id = ?1", params![data.id])?;
            capture_card_cohorts(tx, &mut capture, &replayed)?;

            Ok(())
        })
    })
}

pub fn get_algorithm_decks(db: &Database, id: &str) -> Result<Vec<AlgorithmDeck>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(
                r#"
            SELECT id, title
            FROM decks
            WHERE algorithm_id = ?1
            "#,
            )?;

            let decks = stmt
                .query_map(params![id], get_algorithm_deck_row)?
                .collect::<Result<Vec<_>, _>>()?;

            Ok(decks)
        })
    })
}

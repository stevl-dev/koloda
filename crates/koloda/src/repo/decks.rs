//! Deck SQL — mirrors `@koloda/db-sqlite` `lib/decks.ts`.
//!
//! SQL, plus each write's sync capture of the field groups it changed. Validation lives in `domain/decks`.

use std::cmp::Ordering;

use icu_collator::options::{CollatorOptions, Strength};
use icu_collator::CollatorBorrowed;
use koloda_sync_proto::payload::{self as wire, InitialProductTs, Payload};
use koloda_sync_proto::registry::Kind;
use rusqlite::{params, Connection, OptionalExtension};

use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::{get_current_timestamp, minted_uuidv7};
use crate::domain::common::{normalize_optional_notes, normalize_required_title};
use crate::domain::decks::{Deck, DeckSubtreeTotals, DeleteDeckData, InsertDeckData, UpdateDeckData};
use crate::repo::algorithms::{capture_card_cohorts, get_algorithm, replay_deck_memories};
use crate::repo::sync::capture::Capture;
use crate::repo::templates::get_template;

/// The `WITH RECURSIVE` tables that resolve the deck tree: `deck_tree(id, parent_id)` holds every deck with its
/// resolved parent. A stored parent is dropped when it names no deck, and when the deck sits in a cycle and has the
/// smallest id in it, so every device reads the same tree from the same rows. Mirrors `DECK_TREE_CTES` in
/// `@koloda/db-sqlite` `lib/decks.ts`.
// WHY: every ancestor of a deck in a cycle is in that cycle, because each deck has one parent; so the smallest
// ancestor `deck_walk` reaches from a cycle member is the cycle's smallest id. `UNION` (not `UNION ALL`) ends the
// walk around a cycle.
pub(crate) const DECK_TREE_CTES: &str = r#"
    deck_walk(id, ancestor) AS (
        SELECT d.id, d.parent_id FROM decks d WHERE d.parent_id IN (SELECT id FROM decks)
        UNION
        SELECT w.id, p.parent_id
        FROM deck_walk w
        JOIN decks p ON p.id = w.ancestor
        WHERE p.parent_id IN (SELECT id FROM decks)
    ),
    deck_cycle_root(id) AS (
        SELECT w.id
        FROM deck_walk w
        WHERE w.ancestor = w.id
          AND w.id = (SELECT MIN(a.ancestor) FROM deck_walk a WHERE a.id = w.id)
    ),
    deck_tree(id, parent_id) AS (
        SELECT d.id,
               CASE
                   WHEN d.id IN (SELECT id FROM deck_cycle_root) THEN NULL
                   WHEN d.parent_id IN (SELECT id FROM decks) THEN d.parent_id
               END
        FROM decks d
    )
"#;

// WHY: the Unicode root collation at secondary strength, so case is ignored and accents are not, in every script;
// SQLite's `NOCASE` folds ASCII letters only. Web's `Intl.Collator("en", { sensitivity: "accent" })` is the same rule.
static TITLE_COLLATOR: CollatorBorrowed<'static> = CollatorBorrowed::new_root({
    let mut options = CollatorOptions::default();
    options.strength = Some(Strength::Secondary);
    options
});

/// Orders two rows alphabetically by title, ignoring case, then by id. Mirrors `sortByTitle` in `@koloda/db-sqlite`
/// `lib/decks.ts`.
pub(crate) fn by_title(a: (&str, &str), b: (&str, &str)) -> Ordering {
    TITLE_COLLATOR.compare(a.0, b.0).then_with(|| a.1.cmp(b.1))
}

fn sort_decks(decks: &mut [Deck]) {
    decks.sort_by(|a, b| by_title((&a.title, &a.id), (&b.title, &b.id)));
}

const DECK_COLUMNS: &str =
    "d.id, d.title, d.algorithm_id, d.template_id, d.created_at, d.updated_at, d.notes, t.parent_id, d.description";

fn get_deck_row(row: &rusqlite::Row<'_>) -> Result<Deck, rusqlite::Error> {
    Ok(Deck {
        id: row.get(0)?,
        title: row.get(1)?,
        algorithm_id: row.get(2)?,
        template_id: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
        notes: row.get(6)?,
        parent_id: row.get(7)?,
        description: row.get(8)?,
    })
}

pub fn get_decks(db: &Database) -> Result<Vec<Deck>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let mut stmt = conn.prepare(&format!(
                "WITH RECURSIVE {DECK_TREE_CTES}
                SELECT {DECK_COLUMNS}
                FROM decks d
                JOIN deck_tree t ON t.id = d.id"
            ))?;

            let mut decks = stmt.query_map([], get_deck_row)?.collect::<Result<Vec<_>, _>>()?;
            sort_decks(&mut decks);

            Ok(decks)
        })
    })
}

pub fn get_decks_by_ids(db: &Database, ids: &[String]) -> Result<Vec<Deck>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        if ids.is_empty() {
            return Ok(Vec::new());
        }

        let placeholders: Vec<String> = ids.iter().enumerate().map(|(i, _)| format!("?{}", i + 1)).collect();
        let sql = format!(
            "WITH RECURSIVE {DECK_TREE_CTES}
            SELECT {DECK_COLUMNS}
            FROM decks d
            JOIN deck_tree t ON t.id = d.id
            WHERE d.id IN ({})",
            placeholders.join(", ")
        );

        db.with_conn(|conn| {
            let params: Vec<&dyn rusqlite::ToSql> = ids.iter().map(|id| id as &dyn rusqlite::ToSql).collect();
            let mut stmt = conn.prepare(&sql)?;
            let mut decks = stmt
                .query_map(params.as_slice(), get_deck_row)?
                .collect::<Result<Vec<_>, _>>()?;
            sort_decks(&mut decks);

            Ok(decks)
        })
    })
}

pub fn get_deck(db: &Database, id: &str) -> Result<Option<Deck>, AppError> {
    throw_known_error(error_codes::DB_GET, || db.with_conn(|conn| select_deck(conn, id)))
}

fn select_deck(conn: &Connection, id: &str) -> Result<Option<Deck>, AppError> {
    conn.query_row(
        &format!(
            "WITH RECURSIVE {DECK_TREE_CTES}
            SELECT {DECK_COLUMNS}
            FROM decks d
            JOIN deck_tree t ON t.id = d.id
            WHERE d.id = ?1
            LIMIT 1"
        ),
        params![id],
        get_deck_row,
    )
    .optional()
    .map_err(AppError::from)
}

// INVARIANT: a deck create carries no pointers or description; its algorithm, template, parent, and description travel
// as same-commit update groups (crates/koloda-sync-proto/PROTOCOL.md, Existence and order), the last two only when it
// has one. The parent is
// the stored one, not the resolved one a read gives. A legacy `updated_at` cannot be attributed to a group, so it
// travels only as the create's floor.
pub(crate) fn create_payloads(conn: &Connection, id: &str) -> Result<Vec<Payload>, AppError> {
    let deck = select_deck(conn, id)?.ok_or_else(|| AppError::new(error_codes::DB_GET, None))?;
    let parent_id: Option<String> =
        conn.query_row("SELECT parent_id FROM decks WHERE id = ?1", params![id], |row| {
            row.get(0)
        })?;

    let mut payloads = vec![
        Payload::DeckCreate(wire::DeckCreate {
            title: deck.title,
            notes: deck.notes,
            created_at: deck.created_at,
            initial_product_ts: InitialProductTs::new(),
            legacy_product_ts_floor: deck.updated_at,
        }),
        Payload::DeckAlgorithm(wire::DeckAlgorithm {
            algorithm_id: deck.algorithm_id,
            updated_at: None,
        }),
        Payload::DeckTemplate(wire::DeckTemplate {
            template_id: deck.template_id,
            updated_at: None,
        }),
    ];
    if parent_id.is_some() {
        payloads.push(Payload::DeckParent(wire::DeckParent {
            parent_id,
            updated_at: None,
        }));
    }
    if deck.description.is_some() {
        payloads.push(Payload::DeckDescription(wire::DeckDescription {
            description: deck.description,
            updated_at: None,
        }));
    }
    Ok(payloads)
}

/// `deck_subtree(id)`: deck `?1` and every deck in the resolved tree below it. Follows `DECK_TREE_CTES` in one
/// `WITH RECURSIVE`. Mirrors `DECK_SUBTREE_CTE` in `@koloda/db-sqlite` `lib/decks.ts`.
pub(crate) const DECK_SUBTREE_CTE: &str = r#"
    deck_subtree(id) AS (
        SELECT d.id FROM decks d WHERE d.id = ?1
        UNION
        SELECT t.id FROM deck_tree t JOIN deck_subtree s ON t.parent_id = s.id
    )
"#;

/// Every deck paired with itself and each deck below it, by the resolved tree: `ancestor` heads a subtree that holds
/// `id`. Follows `DECK_TREE_CTES` in one `WITH RECURSIVE`. Mirrors `DECK_CLOSURE_CTE` in `@koloda/db-sqlite`
/// `lib/decks.ts`.
// WHY: `deck_tree` has no cycle, so the walk ends; `UNION` keeps each pair once.
pub(crate) const DECK_CLOSURE_CTE: &str = r#"
    deck_closure(ancestor, id) AS (
        SELECT t.id, t.id FROM deck_tree t
        UNION
        SELECT k.ancestor, t.id FROM deck_closure k JOIN deck_tree t ON t.parent_id = k.id
    )
"#;

/// The `WITH` prefix and the `WHERE` condition that match `column` to deck `?1`, or also to every deck below it.
pub(crate) fn deck_scope_sql(column: &str, with_subdecks: bool) -> (String, String) {
    if with_subdecks {
        (
            format!("WITH RECURSIVE {DECK_TREE_CTES}, {DECK_SUBTREE_CTE}"),
            format!("{column} IN (SELECT id FROM deck_subtree)"),
        )
    } else {
        (String::new(), format!("{column} = ?1"))
    }
}

/// Deck `id` and every deck below it, by id.
pub(crate) fn subtree_ids(conn: &Connection, id: &str) -> Result<Vec<String>, AppError> {
    let ids = conn
        .prepare(&format!(
            "WITH RECURSIVE {DECK_TREE_CTES}, {DECK_SUBTREE_CTE} SELECT id FROM deck_subtree ORDER BY id"
        ))?
        .query_map(params![id], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(ids)
}

/// The deck that reads as the root of the stored cycle deck `id` sits in, when `id` is in one and is not its root.
/// Mirrors `cycleRootAbove` in `@koloda/db-sqlite` `lib/decks.ts`.
fn cycle_root_above(conn: &Connection, id: &str) -> Result<Option<String>, AppError> {
    let root: Option<String> = conn.query_row(
        &format!(
            "WITH RECURSIVE {DECK_TREE_CTES}
            SELECT MIN(w.ancestor) FROM deck_walk w
            WHERE w.id = ?1 AND EXISTS (SELECT 1 FROM deck_walk c WHERE c.id = ?1 AND c.ancestor = ?1)"
        ),
        params![id],
        |row| row.get(0),
    )?;
    Ok(root.filter(|root| root != id))
}

/// Whether `parent_id` names a deck in the resolved tree below `id`.
fn is_below(conn: &Connection, id: &str, parent_id: &str) -> Result<bool, AppError> {
    Ok(subtree_ids(conn, id)?
        .iter()
        .any(|below| below != id && below == parent_id))
}

pub fn get_deck_subtree_totals(db: &Database, id: &str) -> Result<DeckSubtreeTotals, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let totals = conn.query_row(
                &format!(
                    "WITH RECURSIVE {DECK_TREE_CTES}, {DECK_SUBTREE_CTE}
                    SELECT
                        (SELECT COUNT(*) FROM deck_subtree),
                        (SELECT COUNT(*) FROM cards WHERE deck_id IN (SELECT id FROM deck_subtree))"
                ),
                params![id],
                |row| {
                    Ok(DeckSubtreeTotals {
                        decks: row.get(0)?,
                        cards: row.get(1)?,
                    })
                },
            )?;
            Ok(totals)
        })
    })
}

/// Checks a parent for deck `id`, or for a new deck when `id` is `None`: a live deck that is neither the deck itself
/// nor below it, so a move never makes a cycle.
fn check_parent(conn: &Connection, id: Option<&str>, parent_id: &str, not_found: &'static str) -> Result<(), AppError> {
    if id == Some(parent_id) {
        return Err(AppError::new(error_codes::VALIDATION_DECKS_PARENT, None));
    }
    select_deck(conn, parent_id)?
        .ok_or_else(|| AppError::new(not_found, Some(format!("Parent deck id: {parent_id}"))))?;
    if let Some(id) = id {
        if is_below(conn, id, parent_id)? {
            return Err(AppError::new(error_codes::VALIDATION_DECKS_PARENT, None));
        }
    }
    Ok(())
}

pub fn add_deck(db: &Database, data: InsertDeckData) -> Result<Deck, AppError> {
    throw_known_error(error_codes::DB_ADD, || {
        data.validate()?;

        get_algorithm(db, &data.algorithm_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_DECKS_ADD_ALGORITHM,
                Some(format!("Algorithm id: {}", data.algorithm_id)),
            )
        })?;
        get_template(db, &data.template_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_DECKS_ADD_TEMPLATE,
                Some(format!("Template id: {}", data.template_id)),
            )
        })?;

        let now = get_current_timestamp()?;
        let title = normalize_required_title(&data.title);

        let id = db.with_transaction(|tx| {
            if let Some(parent_id) = &data.parent_id {
                check_parent(tx, None, parent_id, error_codes::NOT_FOUND_DECKS_ADD_PARENT)?;
            }
            let id = minted_uuidv7(None);
            tx.execute(
                r#"
                INSERT INTO decks (id, title, algorithm_id, template_id, parent_id, created_at, updated_at)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)
                "#,
                params![id, title, data.algorithm_id, data.template_id, data.parent_id, now],
            )?;

            let mut capture = Capture::begin(tx)?;
            for payload in create_payloads(tx, &id)? {
                capture.write(&id, None, &payload)?;
            }

            Ok(id)
        })?;

        get_deck(db, &id)?.ok_or_else(|| AppError::new(error_codes::DB_ADD, None))
    })
}

pub fn update_deck(db: &Database, data: UpdateDeckData) -> Result<Deck, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        data.values.validate()?;

        get_deck(db, &data.id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_DECKS_UPDATE_DECK,
                Some(format!("Deck id: {}", data.id)),
            )
        })?;
        get_algorithm(db, &data.values.algorithm_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_DECKS_UPDATE_ALGORITHM,
                Some(format!("Algorithm id: {}", data.values.algorithm_id)),
            )
        })?;
        get_template(db, &data.values.template_id)?.ok_or_else(|| {
            AppError::new(
                error_codes::NOT_FOUND_DECKS_UPDATE_TEMPLATE,
                Some(format!("Template id: {}", data.values.template_id)),
            )
        })?;

        let now = get_current_timestamp()?;
        let title = normalize_required_title(&data.values.title);
        let notes = normalize_optional_notes(data.values.notes.clone());
        // WHY: trimmed and dropped when empty by the same rule as notes.
        let description = normalize_optional_notes(data.values.description.clone());

        db.with_transaction(|tx| {
            let Some(original) = select_deck(tx, &data.id)? else {
                return Ok(());
            };
            let title_changed = original.title != title;
            let notes_changed = original.notes != notes;
            let description_changed = original.description != description;
            let algorithm_changed = original.algorithm_id != data.values.algorithm_id;
            let template_changed = original.template_id != data.values.template_id;
            // WHY: compared with the resolved parent, the one the user saw; a stored parent that reads as none is
            // left alone by a save that keeps none.
            let parent = data
                .values
                .parent_id
                .clone()
                .filter(|parent| *parent != original.parent_id);
            if let Some(Some(parent_id)) = &parent {
                check_parent(
                    tx,
                    Some(&data.id),
                    parent_id,
                    error_codes::NOT_FOUND_DECKS_UPDATE_PARENT,
                )?;
            }
            // INVARIANT: a move out of a stored cycle also clears the stored parent of the deck that read as the
            // cycle's root. Its stored parent would otherwise name a deck no longer in a cycle, and the root would
            // read below the deck the user moved out from under it.
            let cycle_root = match &parent {
                Some(_) => cycle_root_above(tx, &data.id)?,
                None => None,
            };
            // INVARIANT: a save with nothing changed writes nothing. Sync derives `updated_at` from the field groups
            // (PROTOCOL.md, `updated_at`), so moving it without a captured change would show a time no other device has.
            let has_changes = title_changed
                || notes_changed
                || description_changed
                || algorithm_changed
                || template_changed
                || parent.is_some();
            if !has_changes {
                return Ok(());
            }
            tx.execute(
                r#"
                UPDATE decks
                SET
                    title = ?1,
                    algorithm_id = ?2,
                    template_id = ?3,
                    notes = ?4,
                    updated_at = ?5,
                    description = ?6
                WHERE id = ?7
                "#,
                params![
                    title,
                    data.values.algorithm_id,
                    data.values.template_id,
                    notes,
                    now,
                    description,
                    data.id
                ],
            )?;

            if let Some(parent_id) = &parent {
                tx.execute(
                    "UPDATE decks SET parent_id = ?1 WHERE id = ?2",
                    params![parent_id, data.id],
                )?;
            }
            if let Some(root) = &cycle_root {
                tx.execute(
                    "UPDATE decks SET parent_id = NULL, updated_at = ?1 WHERE id = ?2",
                    params![now, root],
                )?;
            }
            let replayed = if algorithm_changed {
                replay_deck_memories(tx, &data.id)?
            } else {
                Vec::new()
            };

            let updated_at = Some(now);
            let mut capture = Capture::begin(tx)?;
            if title_changed {
                capture.write(&data.id, None, &Payload::DeckTitle(wire::Title { title, updated_at }))?;
            }
            if notes_changed {
                capture.write(&data.id, None, &Payload::DeckNotes(wire::Notes { notes, updated_at }))?;
            }
            if description_changed {
                capture.write(
                    &data.id,
                    None,
                    &Payload::DeckDescription(wire::DeckDescription {
                        description,
                        updated_at,
                    }),
                )?;
            }
            if algorithm_changed {
                capture.write(
                    &data.id,
                    None,
                    &Payload::DeckAlgorithm(wire::DeckAlgorithm {
                        algorithm_id: data.values.algorithm_id.clone(),
                        updated_at,
                    }),
                )?;
            }
            if template_changed {
                capture.write(
                    &data.id,
                    None,
                    &Payload::DeckTemplate(wire::DeckTemplate {
                        template_id: data.values.template_id.clone(),
                        updated_at,
                    }),
                )?;
            }
            if let Some(parent_id) = parent {
                capture.write(
                    &data.id,
                    None,
                    &Payload::DeckParent(wire::DeckParent { parent_id, updated_at }),
                )?;
            }
            if let Some(root) = &cycle_root {
                capture.write(
                    root,
                    None,
                    &Payload::DeckParent(wire::DeckParent {
                        parent_id: None,
                        updated_at,
                    }),
                )?;
            }
            capture_card_cohorts(tx, &mut capture, &replayed)?;

            Ok(())
        })?;

        get_deck(db, &data.id)?.ok_or_else(|| AppError::new(error_codes::DB_UPDATE, None))
    })
}

/// Deletes the deck and every deck below it, with their entries, cards, and reviews.
// INVARIANT: one tombstone per deck, all in one commit: a deck's parent is no ancestry on the wire
// (crates/koloda-sync-proto/PROTOCOL.md, Referents are not parents), so no receiver cascades from the top deck.
pub fn delete_deck(db: &Database, data: DeleteDeckData) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_DELETE, || {
        db.with_transaction(|tx| {
            let ids = subtree_ids(tx, &data.id)?;
            if !ids.is_empty() {
                let mut capture = Capture::begin(tx)?;
                for id in &ids {
                    capture.delete(Kind::Decks, id, None, None)?;
                }
            }
            for id in &ids {
                tx.execute(
                    r#"
                    DELETE FROM reviews
                    WHERE card_id IN (SELECT id FROM cards WHERE deck_id = ?1)
                    "#,
                    params![id],
                )?;
                tx.execute("DELETE FROM cards WHERE deck_id = ?1", params![id])?;
                tx.execute("DELETE FROM entries WHERE deck_id = ?1", params![id])?;
                tx.execute("DELETE FROM decks WHERE id = ?1", params![id])?;
            }

            Ok(())
        })
    })
}

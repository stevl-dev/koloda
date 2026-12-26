//! Repair of pointers whose referent died (`crates/koloda-sync-proto/PROTOCOL.md` §Deletes, Referents are not
//! parents).
//!
//! Repairs publish through `Capture`, in the transaction that found the dead pointer. They take the stamp right after
//! the write they repair, not the current time: the choice that a repair must not overrule may still be on its way.

use koloda_sync_proto::envelope::Header;
use koloda_sync_proto::hlc::Hlc;
use koloda_sync_proto::payload::{DeckAlgorithm, DeckTemplate, DefaultAlgorithm, DefaultTemplate, Payload};
use koloda_sync_proto::registry::{Group, Kind};
use rusqlite::{params, Connection, OptionalExtension};

use super::apply::{is_present, patch_learning, read_register, table, SCHEDULING_GROUP};
use super::capture::Capture;
use super::outbox::delete_fenced;
use super::{protocol_error, Changed, CREATE_GROUP};
use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};
use crate::app::utility::get_current_timestamp;
use crate::domain::algorithms::InsertAlgorithmData;
use crate::domain::cards::Card;
use crate::domain::templates::InsertTemplateData;
use crate::repo::algorithms::{insert_algorithm, replay_deck_memories, APPLY_COHORT_CARDS};
use crate::repo::cards::scheduling_payload;
use crate::repo::settings::{learning_defaults, LEARNING_SYNC_ID};
use crate::repo::templates::insert_template;

/// The rows a repair creates when a kind has no live row left: the host's first-run starter content.
pub struct Starter {
    pub algorithm: InsertAlgorithmData,
    pub template: InsertTemplateData,
}

/// Deletes the algorithms and templates that the server fenced and no tombstone removed, then repairs learning defaults
/// that name no live row. Returns the kinds it changed.
///
/// Call it after catch-up only. Before that, a missing referent or tombstone may still be on its way.
pub fn repair_after_catch_up(db: &Database, starter: &Starter) -> Result<Vec<Kind>, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let mut changed = Changed::default();
            delete_fenced(tx, starter, &mut changed)?;
            let Some(defaults) = learning_defaults(tx)? else {
                return Ok(changed.0);
            };

            for (kind, id) in [
                (Kind::Algorithms, defaults.algorithm),
                (Kind::Templates, defaults.template),
            ] {
                if is_present(tx, kind, &id)? {
                    continue;
                }
                let successor = tombstone_successor(tx, kind, &id)?;
                let target = repair_target(tx, kind, successor.as_deref(), None, starter, &mut changed)?;
                repair_register(
                    tx,
                    Kind::SettingsLearning,
                    LEARNING_SYNC_ID,
                    kind,
                    &target,
                    &mut changed,
                )?;
            }

            Ok(changed.0)
        })
    })
}

/// Repoints every deck and learning default that names `dead_id` before the referent row is deleted.
pub(super) fn sweep_pointers(
    conn: &Connection,
    kind: Kind,
    dead_id: &str,
    successor: Option<&str>,
    starter: &Starter,
    changed: &mut Changed,
) -> Result<(), AppError> {
    let column = pointer_column(kind)?;
    let decks: Vec<String> = conn
        .prepare(&format!("SELECT id FROM decks WHERE {column} = ?1"))?
        .query_map(params![dead_id], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    let is_default_dead = learning_defaults(conn)?.is_some_and(|defaults| match kind {
        Kind::Algorithms => defaults.algorithm == dead_id,
        _ => defaults.template == dead_id,
    });
    if decks.is_empty() && !is_default_dead {
        return Ok(());
    }

    let target = repair_target(conn, kind, successor, Some(dead_id), starter, changed)?;
    for deck in decks {
        repair_register(conn, Kind::Decks, &deck, kind, &target, changed)?;
    }
    if is_default_dead {
        repair_register(conn, Kind::SettingsLearning, LEARNING_SYNC_ID, kind, &target, changed)?;
    }
    Ok(())
}

/// Repoints the deck or learning default whose incoming pointer, `header`, named a dead referent.
pub(super) fn repoint(
    conn: &Connection,
    header: &Header,
    kind: Kind,
    successor: Option<&str>,
    starter: &Starter,
    changed: &mut Changed,
) -> Result<(), AppError> {
    let target = repair_target(conn, kind, successor, None, starter, changed)?;
    write_repair(
        conn,
        header.kind,
        &header.id,
        kind,
        &target,
        Some(header.stamp.hlc),
        changed,
    )
}

/// The kind's repair target: the live `successor`, else the live row with the lowest id, else a new default row.
///
/// The lowest id is a fixed pick, not an order: devices that hold the same live rows pick the same target.
pub(super) fn repair_target(
    conn: &Connection,
    kind: Kind,
    successor: Option<&str>,
    dying: Option<&str>,
    starter: &Starter,
    changed: &mut Changed,
) -> Result<String, AppError> {
    if let Some(successor) = successor.filter(|successor| Some(*successor) != dying) {
        if is_present(conn, kind, successor)? {
            return Ok(successor.to_string());
        }
    }

    let (table, _) = table(kind);
    let lowest: Option<String> = conn
        .query_row(
            &format!("SELECT id FROM {table} WHERE id IS NOT ?1 ORDER BY id LIMIT 1"),
            params![dying],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(lowest) = lowest {
        return Ok(lowest);
    }

    // WHY: product rules keep a live algorithm and template on each device, but two devices that each delete one
    // of the last two rows still kill both. Every device that meets the empty kind creates its own default.
    let now = get_current_timestamp()?;
    let id = match kind {
        Kind::Algorithms => {
            changed.mark(Kind::AlgorithmRevisions);
            insert_algorithm(conn, &starter.algorithm, now, None)?
        }
        Kind::Templates => insert_template(conn, &starter.template, now, None)?,
        _ => return Err(protocol_error("only algorithms and templates are repair targets")),
    };
    changed.mark(kind);
    Ok(id)
}

pub(super) fn tombstone_successor(conn: &Connection, kind: Kind, id: &str) -> Result<Option<String>, AppError> {
    Ok(conn
        .query_row(
            "SELECT successor FROM sync_tombstones WHERE kind = ?1 AND id = ?2",
            params![kind.as_wire(), id],
            |row| row.get(0),
        )
        .optional()?
        .flatten())
}

/// Repoints one deck or learning default that this device holds, whose pointer names a dead referent.
fn repair_register(
    conn: &Connection,
    holder: Kind,
    holder_id: &str,
    kind: Kind,
    target: &str,
    changed: &mut Changed,
) -> Result<(), AppError> {
    let group = pointer_group(holder, kind).as_wire();
    // INVARIANT: a deck whose pointer register is still its create's floor stands on a placeholder. That is local only:
    // the deck's own pointer is on its way, and publishing the placeholder would compete with it (PROTOCOL.md,
    // Existence and order).
    if read_register(conn, holder, holder_id, group)?.is_some_and(|register| register.is_synthetic) {
        point(conn, holder, holder_id, kind, target)?;
        changed.mark(holder);
        return Ok(());
    }
    let replaced = replaced_stamp(conn, holder, holder_id, group)?;
    write_repair(conn, holder, holder_id, kind, target, replaced, changed)
}

/// The stamp a repair of the group goes right after, or `None` for a group that is captured as a local write.
// WHY: no other device knows a row whose create never left, so none can hold a later choice about it. A re-stamp can
// still lift that create, and other devices would drop a repair that stayed below its floor.
fn replaced_stamp(conn: &Connection, kind: Kind, id: &str, group: &str) -> Result<Option<Hlc>, AppError> {
    let is_unsent: bool = conn.query_row(UNSENT_CREATE, params![kind.as_wire(), id, CREATE_GROUP], |row| {
        row.get(0)
    })?;
    if is_unsent {
        return Ok(None);
    }
    Ok(read_register(conn, kind, id, group)?.map(|register| register.stamp.hlc))
}

pub(super) const UNSENT_CREATE: &str = r#"
    SELECT EXISTS (
        SELECT 1 FROM sync_outbox o JOIN sync_cohorts c ON c.commit_id = o.commit_id
        WHERE o.kind = ?1 AND o.id = ?2 AND o.group_name = ?3 AND c.state = 'local'
    )
"#;

/// Repoints one deck or learning default and publishes it right after `replaced`, with the memory of the deck's cards.
// INVARIANT: a repair writes only the dead pointer's group, never the sibling pointer, and keeps the deck's
// product timestamp: repairing a pointer is not an edit (PROTOCOL.md, Referents are not parents).
fn write_repair(
    conn: &Connection,
    holder: Kind,
    holder_id: &str,
    kind: Kind,
    target: &str,
    replaced: Option<Hlc>,
    changed: &mut Changed,
) -> Result<(), AppError> {
    let payload = point(conn, holder, holder_id, kind, target)?;
    changed.mark(holder);
    // WHY: this device alone saw the deck move, so it replays the deck's cards as a local re-point does
    // (PROTOCOL.md, Referents are not parents).
    let mut cards = Vec::new();
    if holder == Kind::Decks && kind == Kind::Algorithms {
        for card in replay_deck_memories(conn, holder_id)? {
            let replaced = replaced_stamp(conn, Kind::Cards, &card.id, SCHEDULING_GROUP)?;
            cards.push((card, replaced));
        }
    }
    if !cards.is_empty() {
        changed.mark(Kind::Cards);
    }

    // INVARIANT: the cards follow their pointer, so it never lands in a later cohort than the cards it moved. A cohort
    // holds repairs or local writes, never both, since only the local ones may take a new stamp.
    let is_repair = replaced.is_some();
    let (first, other): (Vec<_>, Vec<_>) = cards.into_iter().partition(|(_, at)| at.is_some() == is_repair);
    let mut capture = Capture::begin(conn)?;
    capture_part(&mut capture, replaced, holder_id, None, &payload)?;
    let mut chunks = first.chunks(APPLY_COHORT_CARDS);
    capture_cards(&mut capture, chunks.next().unwrap_or_default())?;
    for chunk in chunks.chain(other.chunks(APPLY_COHORT_CARDS)) {
        capture_cards(&mut Capture::begin(conn)?, chunk)?;
    }
    Ok(())
}

fn capture_cards(capture: &mut Capture<'_>, cards: &[(Card, Option<Hlc>)]) -> Result<(), AppError> {
    for (card, replaced) in cards {
        let payload = Payload::CardScheduling(scheduling_payload(card));
        capture_part(capture, *replaced, &card.id, Some(&card.entry_id), &payload)?;
    }
    Ok(())
}

fn capture_part(
    capture: &mut Capture<'_>,
    replaced: Option<Hlc>,
    id: &str,
    parent: Option<&str>,
    payload: &Payload,
) -> Result<(), AppError> {
    match replaced {
        Some(replaced) => capture.write_after(replaced, id, parent, payload),
        None => capture.write(id, parent, payload),
    }
}

/// Stores the holder's pointer to `target` and returns its payload.
fn point(conn: &Connection, holder: Kind, holder_id: &str, kind: Kind, target: &str) -> Result<Payload, AppError> {
    let target = target.to_string();
    if holder != Kind::Decks {
        let payload = match kind {
            Kind::Algorithms => Payload::LearningDefaultAlgorithm(DefaultAlgorithm { algorithm_id: target }),
            _ => Payload::LearningDefaultTemplate(DefaultTemplate { template_id: target }),
        };
        patch_learning(conn, holder_id, &payload)?;
        return Ok(payload);
    }

    let column = pointer_column(kind)?;
    conn.execute(
        &format!("UPDATE decks SET {column} = ?1 WHERE id = ?2"),
        params![target, holder_id],
    )?;
    let updated_at: Option<i64> = conn.query_row(
        "SELECT updated_at FROM decks WHERE id = ?1",
        params![holder_id],
        |row| row.get(0),
    )?;
    Ok(match kind {
        Kind::Algorithms => Payload::DeckAlgorithm(DeckAlgorithm {
            algorithm_id: target,
            updated_at,
        }),
        _ => Payload::DeckTemplate(DeckTemplate {
            template_id: target,
            updated_at,
        }),
    })
}

fn pointer_group(holder: Kind, kind: Kind) -> Group {
    match (holder, kind) {
        (Kind::Decks, Kind::Algorithms) => Group::Algorithm,
        (Kind::Decks, _) => Group::Template,
        (_, Kind::Algorithms) => Group::DefaultsAlgorithm,
        _ => Group::DefaultsTemplate,
    }
}

fn pointer_column(kind: Kind) -> Result<&'static str, AppError> {
    match kind {
        Kind::Algorithms => Ok("algorithm_id"),
        Kind::Templates => Ok("template_id"),
        _ => Err(protocol_error("only algorithms and templates are referents")),
    }
}

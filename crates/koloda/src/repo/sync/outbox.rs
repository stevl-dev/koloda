//! Push batches and their outcomes (`crates/koloda-sync-proto/PROTOCOL.md` §Cohorts, §Outbox, §Push outcomes).
//!
//! A batch puts its rows in flight and its `local` cohorts in `uncertain`. Its reply, its loss, or its refusal then
//! settles every row it carried in one transaction.

use std::collections::{BTreeMap, HashSet};

use koloda_sync_proto::envelope::{digest, Envelope, Header};
use koloda_sync_proto::hlc::{DeviceId, Hlc};
use koloda_sync_proto::payload::reseal;
use koloda_sync_proto::registry::{Group, Kind, FIRST_SCHEMA};
use koloda_sync_proto::transport::{DependencyAction, HeldReason, Outcome, PushOutcome};
use rusqlite::{params, Connection, OptionalExtension, ToSql};

use super::apply::{delete_entity, drop_entity, is_present};
use super::attachments;
use super::repair::Starter;
use super::{protocol_error, renumber_row, Changed, StampValues, WriteSchemas, FENCED_REASON, SPACE_SCHEMA_REASON};
use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};

/// Outbox rows in ascending `sender_seq`, whole cohorts only.
pub struct Batch {
    pub items: Vec<BatchItem>,
}

pub struct BatchItem {
    pub sender_seq: u64,
    pub envelope: Vec<u8>,
}

/// The kinds whose product rows a settled reply changed, and whether the file turned out to be behind its own
/// device record, so pushing must stop (`PROTOCOL.md` §Devices).
pub struct Settled {
    pub changed: Vec<Kind>,
    pub is_behind: bool,
}

pub fn push_batch(db: &Database, max_items: usize, max_bytes: usize) -> Result<Batch, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            // WHY: a row still in flight went out in a push whose outcome never arrived, perhaps because the app
            // stopped mid-push. Any member may have been consumed, so its cohort keeps its stamp.
            tx.execute(
                r#"
                UPDATE sync_cohorts SET state = 'fixed'
                WHERE state = 'uncertain' AND commit_id IN (SELECT commit_id FROM sync_outbox WHERE in_flight = 1)
                "#,
                [],
            )?;

            let picked = cohorts(tx, max_items, max_bytes)?;
            let mut seqs: Vec<u64> = Vec::new();
            for commit_id in &picked {
                let cohort_seqs = tx
                    .prepare("SELECT sender_seq FROM sync_outbox WHERE commit_id = ?1")?
                    .query_map(params![commit_id], |row| row.get(0))?
                    .collect::<Result<Vec<u64>, _>>()?;
                seqs.extend(cohort_seqs);
            }
            seqs.sort_unstable();
            let mut batch = Vec::with_capacity(seqs.len());
            for sender_seq in seqs {
                tx.execute(
                    "UPDATE sync_outbox SET in_flight = 1 WHERE sender_seq = ?1",
                    params![sender_seq],
                )?;
                let envelope = tx.query_row(
                    "SELECT envelope FROM sync_outbox WHERE sender_seq = ?1",
                    params![sender_seq],
                    |row| row.get(0),
                )?;
                batch.push(BatchItem { sender_seq, envelope });
            }
            for commit_id in &picked {
                tx.execute(
                    "UPDATE sync_cohorts SET state = 'uncertain' WHERE commit_id = ?1 AND state = 'local'",
                    params![commit_id],
                )?;
            }
            Ok(Batch { items: batch })
        })
    })
}

/// The commit ids of the cohorts the next batch takes, read one row per cohort until the batch is full.
// WHY: rows already in flight come first, so a lost reply's bytes go out again before anything new.
fn cohorts(conn: &Connection, max_items: usize, max_bytes: usize) -> Result<Vec<Vec<u8>>, AppError> {
    let mut statement = conn.prepare(
        r#"
        SELECT commit_id, COUNT(*), SUM(length(envelope)) FROM sync_outbox
        GROUP BY commit_id
        ORDER BY MAX(in_flight) DESC, MIN(sender_seq)
        "#,
    )?;
    let mut rows = statement.query([])?;
    let mut picked = Vec::new();
    let (mut items, mut bytes) = (0, 0);
    while let Some(row) = rows.next()? {
        let (cohort_items, cohort_bytes): (usize, usize) = (row.get(1)?, row.get(2)?);
        // INVARIANT: a push never splits a cohort. A cohort past either cap still goes alone, so every batch makes
        // progress.
        if !picked.is_empty() && (items + cohort_items > max_items || bytes + cohort_bytes > max_bytes) {
            break;
        }
        items += cohort_items;
        bytes += cohort_bytes;
        picked.push(row.get(0)?);
    }
    Ok(picked)
}

/// Applies a push reply: one outcome per item, in item order, ending early at `seq_reused`.
pub fn settle_push(
    db: &Database,
    batch: &Batch,
    outcomes: &[PushOutcome],
    starter: &Starter,
) -> Result<Settled, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            if outcomes.len() > batch.items.len() {
                return Err(protocol_error("a push reply has more outcomes than the push had items"));
            }
            let own: Vec<u8> = tx.query_row("SELECT device_id FROM sync_state WHERE id = 1", [], |row| row.get(0))?;
            let own = DeviceId(<[u8; 16]>::try_from(own.as_slice()).map_err(protocol_error)?);
            let commits = batch_commits(tx, batch)?;

            let mut changed = Changed::default();
            let mut consumed = HashSet::new();
            let mut reached = 0;
            let mut highest_consumed = 0;
            let mut is_behind = false;
            for (item, outcome) in batch.items.iter().zip(outcomes) {
                if item.sender_seq != outcome.sender_seq {
                    return Err(protocol_error("push outcomes answer the items in order"));
                }
                if outcome.outcome == Outcome::SeqReused {
                    is_behind = true;
                    break;
                }
                let commit_id = settle_item(tx, item, outcome.outcome, own, starter, &mut changed)?;
                attachments::queue_uploads(tx, &outcome.missing_attachments)?;
                consumed.insert(commit_id);
                reached += 1;
                highest_consumed = item.sender_seq;
            }
            tx.execute(
                "UPDATE sync_state SET last_observed_server_seq = MAX(last_observed_server_seq, ?1) WHERE id = 1",
                params![highest_consumed],
            )?;

            // WHY: an item the reply did not reach was not consumed. A first send leaves flight, so a later write may
            // still replace it; a fixed cohort's row keeps its bytes, which an earlier lost push may have consumed.
            for item in batch.items.iter().skip(reached) {
                tx.execute(
                    r#"
                    UPDATE sync_outbox SET in_flight = 0
                    WHERE sender_seq = ?1
                      AND commit_id IN (SELECT commit_id FROM sync_cohorts WHERE state = 'uncertain')
                    "#,
                    params![item.sender_seq],
                )?;
            }
            for commit_id in &commits {
                let state = if consumed.contains(commit_id) {
                    mark_consumed(tx, commit_id)?;
                    "fixed"
                } else {
                    "local"
                };
                settle_cohort(tx, commit_id, state)?;
            }

            Ok(Settled {
                changed: changed.0,
                is_behind,
            })
        })
    })
}

// INVARIANT: a consumed cohort's stamp is no longer only local, and its cohort row goes once its last member settles.
// The stable high-water keeps the stamp, so a later re-stamp issues above it (PROTOCOL.md, Cohorts).
pub(super) fn mark_consumed(conn: &Connection, commit_id: &[u8]) -> Result<(), AppError> {
    conn.execute(
        "UPDATE sync_cohorts SET has_consumed = 1 WHERE commit_id = ?1",
        params![commit_id],
    )?;
    conn.execute(
        r#"
        UPDATE sync_state SET stable_hlc = MAX(stable_hlc, (SELECT hlc FROM sync_cohorts WHERE commit_id = ?1))
        WHERE id = 1 AND EXISTS (SELECT 1 FROM sync_cohorts WHERE commit_id = ?1)
        "#,
        params![commit_id],
    )?;
    Ok(())
}

/// Applies one consumed outcome in the transaction that clears or moves its row, and returns the row's cohort.
pub(super) fn settle_item(
    conn: &Connection,
    item: &BatchItem,
    outcome: Outcome,
    own: DeviceId,
    starter: &Starter,
    changed: &mut Changed,
) -> Result<Vec<u8>, AppError> {
    let (commit_id, kind): (Vec<u8>, String) = conn
        .query_row(
            "SELECT commit_id, kind FROM sync_outbox WHERE sender_seq = ?1 AND in_flight = 1",
            params![item.sender_seq],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| protocol_error(format!("seq {} is not in flight", item.sender_seq)))?;

    // WHY: only the tombstone names the successor. Deleted here, an algorithm would leave its decks on the lowest id,
    // and nothing would move them to the successor once the tombstone is pulled. `delete_fenced` ends the wait.
    let is_fenced_referent = matches!(outcome, Outcome::Fenced)
        && [Kind::Algorithms, Kind::Templates]
            .iter()
            .any(|referent| referent.as_wire() == kind);
    let held = match outcome {
        Outcome::Held { reason } => Some(match reason {
            HeldReason::Schema => "schema",
            HeldReason::Dependency => "dependency",
            HeldReason::Quota => "quota",
        }),
        _ => is_fenced_referent.then_some(FENCED_REASON),
    };
    if let Some(reason) = held {
        conn.execute(
            r#"
            INSERT INTO sync_held (sender_seq, kind, id, group_name, commit_id, envelope, reason)
            SELECT sender_seq, kind, id, group_name, commit_id, envelope, ?2 FROM sync_outbox WHERE sender_seq = ?1
            "#,
            params![item.sender_seq, reason],
        )?;
    }
    conn.execute(
        "DELETE FROM sync_outbox WHERE sender_seq = ?1",
        params![item.sender_seq],
    )?;

    match outcome {
        // WHY: the server fenced the entity, so its tombstone is in the log; deleting here, fenced at the rejected
        // stamp, leaves the tombstone nothing to do when it is pulled.
        Outcome::Fenced if !is_fenced_referent => {
            let header = Envelope::decode(&item.envelope).map_err(protocol_error)?.header;
            let values = StampValues::new(
                header.stamp,
                own,
                i64::try_from(item.sender_seq).map_err(protocol_error)?,
            )?;
            delete_entity(conn, &header, None, &values, starter, changed)?;
        }
        // WHY: a dead parent or template takes the entity with it, and its tombstone arrives by pull; publishing a
        // delete of the entity would add nothing.
        Outcome::DependencyFenced {
            action: DependencyAction::DropEntity,
        } => {
            let header = Envelope::decode(&item.envelope).map_err(protocol_error)?.header;
            drop_entity(conn, header.kind, &header.id, changed)?;
        }
        // WHY: the local row keeps its value. `existence` is a capture bug that heal re-push repairs, and a pointer to
        // a dead referent is swept when the referent's tombstone is pulled.
        Outcome::Fenced
        | Outcome::Applied
        | Outcome::Stale
        | Outcome::Existence
        | Outcome::DependencyFenced {
            action: DependencyAction::RepairPointer,
        }
        | Outcome::Held { .. }
        | Outcome::SeqReused => {}
    }
    Ok(commit_id)
}

/// Forgets the writes of algorithms and templates that came back `fenced`, and deletes each one still here.
///
/// Call it after catch-up only: until then its tombstone may still be on its way, with the successor.
// WHY: a tombstone does not always arrive. A re-bootstrap keeps a row whose create waits for a heal, and its snapshot
// takes the cursor past the tombstone, so nothing else would ever remove the row from this device.
pub(super) fn delete_fenced(conn: &Connection, starter: &Starter, changed: &mut Changed) -> Result<(), AppError> {
    let rows = held_rows(conn, &format!("reason = '{FENCED_REASON}'"))?;
    if rows.is_empty() {
        return Ok(());
    }
    let own: Vec<u8> = conn.query_row("SELECT device_id FROM sync_state WHERE id = 1", [], |row| row.get(0))?;
    let own = DeviceId(<[u8; 16]>::try_from(own.as_slice()).map_err(protocol_error)?);
    for row in rows {
        conn.execute("DELETE FROM sync_held WHERE sender_seq = ?1", params![row.sender_seq])?;
        let header = Envelope::decode(&row.envelope).map_err(protocol_error)?.header;
        // INVARIANT: a tombstone that did arrive stays as it is; writing over it would lose its successor.
        if is_present(conn, header.kind, &header.id)? {
            let values = StampValues::new(header.stamp, own, row.sender_seq)?;
            delete_entity(conn, &header, None, &values, starter, changed)?;
        }
    }
    Ok(())
}

pub fn pending_count(db: &Database) -> Result<usize, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let count = conn.query_row("SELECT COUNT(*) FROM sync_outbox", [], |row| row.get(0))?;
            Ok(count)
        })
    })
}

/// The bytes of every envelope in the outbox, which a push of them all would send.
pub fn pending_bytes(db: &Database) -> Result<u64, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let bytes = conn.query_row(
                "SELECT COALESCE(SUM(length(envelope)), 0) FROM sync_outbox",
                [],
                |row| row.get(0),
            )?;
            Ok(bytes)
        })
    })
}

/// The lowest seq still in the outbox, where receipts for a switch to a new device id start.
pub fn lowest_pending_seq(db: &Database) -> Result<Option<u64>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| Ok(conn.query_row("SELECT MIN(sender_seq) FROM sync_outbox", [], |row| row.get(0))?))
    })
}

/// The lowest and the highest seq in flight: rows that went out, and no reply told what became of them.
pub fn in_flight_seqs(db: &Database) -> Result<Option<(u64, u64)>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let (lowest, highest): (Option<u64>, Option<u64>) = conn.query_row(
                "SELECT MIN(sender_seq), MAX(sender_seq) FROM sync_outbox WHERE in_flight = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            Ok(lowest.zip(highest))
        })
    })
}

/// The writes in `sync_held`, by what clears their reason.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct HeldCounts {
    /// Waiting for room in the space, or for a create that still waits.
    pub for_room: usize,
    /// Waiting for the operator to raise the space to the schema their group needs.
    pub for_space: usize,
    /// Refused as below the space's schema, which only a newer app writes.
    pub for_app: usize,
}

pub fn held_counts(db: &Database) -> Result<HeldCounts, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let counts = conn.query_row(
                r#"
                SELECT COUNT(*) FILTER (WHERE reason NOT IN (?1, ?2, 'schema')),
                    COUNT(*) FILTER (WHERE reason = ?1),
                    COUNT(*) FILTER (WHERE reason = 'schema')
                FROM sync_held
                "#,
                params![SPACE_SCHEMA_REASON, FENCED_REASON],
                |row| {
                    Ok(HeldCounts {
                        for_room: row.get(0)?,
                        for_space: row.get(1)?,
                        for_app: row.get(2)?,
                    })
                },
            )?;
            Ok(counts)
        })
    })
}

/// Moves the writes held for `quota`, and every write held for `dependency`, back to the outbox once the space has room;
/// returns how many went back (`PROTOCOL.md` §Push outcomes). While no write is held for `quota`, only the `dependency`
/// writes whose create no longer waits go back.
pub fn release_held(db: &Database) -> Result<usize, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let has_quota: bool = tx.query_row(
                "SELECT EXISTS (SELECT 1 FROM sync_held WHERE reason = 'quota')",
                [],
                |row| row.get(0),
            )?;
            let held = if has_quota {
                held_rows(tx, "reason IN ('quota', 'dependency')")?
            } else {
                settled_dependents(tx)?
            };
            let held = at_current_schema(tx, held, &WriteSchemas::read(tx)?)?;
            requeue(tx, held, Vec::new())
        })
    })
}

/// Moves every write the server consumed as `held` back to the outbox, ahead of the pending ones, for a file that took
/// a new device id (`PROTOCOL.md` §Behind its own record).
///
/// WHY: the server knows which creates it held by their sender. Under the new id it would refuse a write that names one
/// instead of holding it.
/// INVARIANT: creates go first, referents and parents before the rows that name them, then updates, then deletes. Seq
/// order alone is not enough: a raise can release an entry's create and have it held again behind its card's.
pub(super) fn requeue_consumed(tx: &Connection) -> Result<usize, AppError> {
    const CREATE_ORDER: [Kind; 5] = [
        Kind::Algorithms,
        Kind::Templates,
        Kind::Decks,
        Kind::Entries,
        Kind::Cards,
    ];
    let mut held = Vec::new();
    for row in held_rows(tx, "reason IN ('quota', 'dependency', 'schema')")? {
        let header = Envelope::decode(&row.envelope).map_err(protocol_error)?.header;
        let rank = match header.group {
            Some(Group::Create) => CREATE_ORDER.iter().position(|kind| *kind == header.kind),
            Some(_) => Some(CREATE_ORDER.len()),
            None => Some(CREATE_ORDER.len() + 1),
        };
        held.push((rank, row));
    }
    // WHY: stable, so rows of one rank stay in seq order.
    held.sort_by_key(|(rank, _)| *rank);
    let held = held.into_iter().map(|(_, row)| row).collect();
    let held = at_current_schema(tx, held, &WriteSchemas::read(tx)?)?;
    requeue(tx, held, Vec::new())
}

/// Pairs each consumed write with the schema to seal it again at, or with none when it is at its kind's current one. A
/// write of a group the space does not write stays in `sync_held` as `space_schema`.
///
/// WHY: a restore can take the space below the schema a held write was sealed at (`PROTOCOL.md` §Server restore), and
/// one such write fails every push.
/// INVARIANT: one waiting write per group. A write overwritten since, or one the heal scan put there already, goes.
fn at_current_schema(
    tx: &Connection,
    rows: Vec<HeldRow>,
    schemas: &WriteSchemas,
) -> Result<Vec<(HeldRow, Option<u32>)>, AppError> {
    let mut paired = Vec::with_capacity(rows.len());
    for row in rows {
        let header = Envelope::decode(&row.envelope).map_err(protocol_error)?.header;
        if schemas.admits(header.kind, header.group) {
            let schema = schemas.of(header.kind);
            paired.push((row, (header.schema != schema).then_some(schema)));
            continue;
        }
        let already_waits: bool = tx.query_row(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM sync_held WHERE kind = ?1 AND id = ?2 AND group_name = ?3 AND reason = ?4
            )
            "#,
            params![
                header.kind.as_wire(),
                header.id,
                header.group.map(|group| group.as_wire()),
                SPACE_SCHEMA_REASON
            ],
            |row| row.get(0),
        )?;
        if already_waits || Home::of(tx, &header)?.is_none() {
            tx.execute("DELETE FROM sync_held WHERE sender_seq = ?1", params![row.sender_seq])?;
            super::delete_empty_cohort(tx, &row.commit_id)?;
        } else {
            tx.execute(
                "UPDATE sync_held SET reason = ?2 WHERE sender_seq = ?1",
                params![row.sender_seq, SPACE_SCHEMA_REASON],
            )?;
        }
    }
    Ok(paired)
}

/// The writes held for `dependency` that name no entity whose create still waits in `sync_held` or `sync_outbox`.
///
/// WHY: a dependent in flight when its create was released comes back `held` after it, with no other hold left to
/// release it beside.
fn settled_dependents(tx: &Connection) -> Result<Vec<HeldRow>, AppError> {
    let dependents = held_rows(tx, "reason = 'dependency'")?;
    if dependents.is_empty() {
        return Ok(dependents);
    }
    let mut waiting: HashSet<(String, String)> = tx
        .prepare(
            r#"
            SELECT kind, id FROM sync_outbox WHERE group_name = 'create'
            UNION ALL
            SELECT kind, id FROM sync_held WHERE group_name = 'create' AND reason != 'dependency'
            "#,
        )?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;

    let mut settled = Vec::new();
    // INVARIANT: in seq order, which capture made topological, so a create that keeps waiting is known before the
    // writes that name it.
    for row in dependents {
        let header = Envelope::decode(&row.envelope).map_err(protocol_error)?.header;
        let is_create = header.group == Some(Group::Create);
        let own = (!is_create && header.group.is_some()).then_some((header.kind, header.id.as_str()));
        let named = [
            own,
            header.kind.spec().parent.zip(header.parent.as_deref()),
            header.refs.algorithm_id.as_deref().map(|id| (Kind::Algorithms, id)),
            header.refs.template_id.as_deref().map(|id| (Kind::Templates, id)),
        ];
        let is_waiting = named
            .into_iter()
            .flatten()
            .any(|(kind, id)| waiting.contains(&(kind.as_wire().to_string(), id.to_string())));
        if !is_waiting {
            settled.push(row);
        } else if is_create {
            waiting.insert((header.kind.as_wire().to_string(), header.id.clone()));
        }
    }
    Ok(settled)
}

/// Records the schemas the space writes each kind at, from a device record, and moves every write they affect;
/// returns how many held writes went back to the outbox (`PROTOCOL.md` §Schema versions).
///
/// When the schemas changed, a write not yet sent is sealed again at its kind's new schema, in place. A write held for
/// `schema` at another one goes back at the tail sealed at the current one, with every write held for `dependency` behind
/// it, since those name a create the space held. A write waiting for its group goes out once the space writes the group.
pub fn note_write_schemas(db: &Database, schemas: &BTreeMap<String, u32>) -> Result<usize, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            // WHY: stored as the schemas this app writes at, not as the record gave them, so an app update that
            // writes a kind's newer schema reads as a change at its first record.
            let effective: BTreeMap<&str, u32> = Kind::ALL
                .into_iter()
                .map(|kind| {
                    let space = schemas.get(kind.as_wire()).copied().unwrap_or(FIRST_SCHEMA);
                    (kind.as_wire(), space.clamp(FIRST_SCHEMA, kind.spec().schema))
                })
                .collect();
            let text = serde_json::to_string(&effective).map_err(protocol_error)?;
            let changed = tx.execute(
                "UPDATE sync_state SET write_schemas = ?1 WHERE id = 1 AND write_schemas IS NOT ?1",
                params![text],
            )?;
            let schemas = WriteSchemas::read(tx)?;
            if changed > 0 {
                reseal_unsent(tx, &schemas)?;
            }

            // WHY: checked on every record, not only on a change: a row in flight at the change goes out again with
            // its old bytes and may come back `held` afterwards. One already sealed at the current schema stays, so a
            // hold the space repeats is not released again.
            let mut held = Vec::new();
            for row in held_rows(tx, "reason = 'schema'")? {
                let header = Envelope::decode(&row.envelope).map_err(protocol_error)?.header;
                let schema = schemas.of(header.kind);
                if header.schema != schema && schemas.admits(header.kind, header.group) {
                    held.push((row, Some(schema)));
                }
            }
            if !held.is_empty() {
                let dependents = held_rows(tx, "reason = 'dependency'")?;
                held.extend(at_current_schema(tx, dependents, &schemas)?);
                held.sort_by_key(|(row, _)| row.sender_seq);
            }

            // WHY: checked on every record too: a write whose commit is still in flight waits for that push to settle,
            // since a cohort a push took must not grow before its outcome arrives.
            let mut waiting = Vec::new();
            let filter =
                "reason = 'space_schema' AND commit_id NOT IN (SELECT commit_id FROM sync_outbox WHERE in_flight = 1)";
            for row in held_rows(tx, filter)? {
                let header = Envelope::decode(&row.envelope).map_err(protocol_error)?.header;
                if schemas.admits(header.kind, header.group) {
                    let schema = schemas.of(header.kind);
                    waiting.push((row, Some(schema)));
                }
            }
            requeue(tx, held, waiting)
        })
    })
}

/// Seals each unsent outbox row again at its kind's schema; a group the space does not write moves to `sync_held`.
fn reseal_unsent(tx: &Connection, schemas: &WriteSchemas) -> Result<(), AppError> {
    let unsent: Vec<(i64, Vec<u8>)> = tx
        .prepare("SELECT sender_seq, envelope FROM sync_outbox WHERE in_flight = 0")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (sender_seq, envelope) in unsent {
        let header = Envelope::decode(&envelope).map_err(protocol_error)?.header;
        let schema = schemas.of(header.kind);
        if header.schema == schema {
            continue;
        }
        if !schemas.admits(header.kind, header.group) {
            tx.execute(
                r#"
                INSERT INTO sync_held (sender_seq, kind, id, group_name, commit_id, envelope, reason)
                SELECT sender_seq, kind, id, group_name, commit_id, envelope, ?2
                FROM sync_outbox WHERE sender_seq = ?1
                "#,
                params![sender_seq, SPACE_SCHEMA_REASON],
            )?;
            tx.execute("DELETE FROM sync_outbox WHERE sender_seq = ?1", params![sender_seq])?;
            continue;
        }
        let sealed = reseal(&envelope, schema).map_err(protocol_error)?;
        tx.execute(
            "UPDATE sync_outbox SET envelope = ?2, digest = ?3 WHERE sender_seq = ?1",
            params![sender_seq, sealed.bytes, digest(&sealed.bytes).0.as_slice()],
        )?;
    }
    Ok(())
}

struct HeldRow {
    sender_seq: i64,
    commit_id: Vec<u8>,
    envelope: Vec<u8>,
}

fn held_rows(conn: &Connection, filter: &str) -> Result<Vec<HeldRow>, AppError> {
    Ok(conn
        .prepare(&format!(
            "SELECT sender_seq, commit_id, envelope FROM sync_held WHERE {filter} ORDER BY sender_seq"
        ))?
        .query_map([], |row| {
            Ok(HeldRow {
                sender_seq: row.get(0)?,
                commit_id: row.get(1)?,
                envelope: row.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?)
}

/// One row of the outbox's new order.
enum Queued {
    Pending { sender_seq: i64, kind: String, id: String },
    Held(HeldRow, Option<u32>, Release),
}

#[derive(Clone, Copy, PartialEq)]
enum Release {
    /// The server consumed the write as `held`.
    Consumed,
    /// The write waited for its space's schema and was never sent.
    Waited,
}

/// Moves held writes to the outbox, each sealed again at the schema paired with it if any, and gives the outbox a new
/// order; returns how many went back.
///
/// INVARIANT: `held` writes go first, in the order given, and the writes still pending move behind them, so a write
/// that names a held create goes out after it. A `waiting` write goes right after the last pending write of its
/// commit, so a push never splits that cohort around writes of others, and else at the tail.
///
/// INVARIANT: a released write keeps its stamp and `commit_id`, and takes a new seq; the register, origin, or
/// tombstone it lives in takes that seq. A write the server consumed marks its cohort `fixed` and consumed. A waiting
/// one joins its cohort while that is pending, and else a `fixed` one, since its siblings went out.
fn requeue(
    tx: &Connection,
    held: Vec<(HeldRow, Option<u32>)>,
    waiting: Vec<(HeldRow, Option<u32>)>,
) -> Result<usize, AppError> {
    if held.is_empty() && waiting.is_empty() {
        return Ok(0);
    }
    let (device, mut next): (Vec<u8>, i64) = tx.query_row(
        "SELECT device_id, next_sender_seq FROM sync_state WHERE id = 1",
        [],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let pending: Vec<(i64, String, String, Vec<u8>)> = tx
        .prepare("SELECT sender_seq, kind, id, commit_id FROM sync_outbox WHERE in_flight = 0 ORDER BY sender_seq")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))?
        .collect::<Result<_, _>>()?;

    let mut order: Vec<Queued> = held
        .into_iter()
        .map(|(row, schema)| Queued::Held(row, schema, Release::Consumed))
        .collect();
    let mut waiting: Vec<Option<(HeldRow, Option<u32>)>> = waiting.into_iter().map(Some).collect();
    for (at, (sender_seq, kind, id, commit_id)) in pending.iter().enumerate() {
        order.push(Queued::Pending {
            sender_seq: *sender_seq,
            kind: kind.clone(),
            id: id.clone(),
        });
        let is_last_of_commit = pending.iter().skip(at + 1).all(|later| later.3 != *commit_id);
        if is_last_of_commit {
            for slot in &mut waiting {
                if slot.as_ref().is_some_and(|(row, _)| row.commit_id == *commit_id) {
                    let (row, schema) = slot.take().expect("the slot is filled");
                    order.push(Queued::Held(row, schema, Release::Waited));
                }
            }
        }
    }
    order.extend(
        waiting
            .into_iter()
            .flatten()
            .map(|(row, schema)| Queued::Held(row, schema, Release::Waited)),
    );

    let mut released = 0;
    for queued in order {
        match queued {
            Queued::Pending { sender_seq, kind, id } => {
                let new_seq = next;
                next += 1;
                tx.execute(
                    "UPDATE sync_outbox SET sender_seq = ?2 WHERE sender_seq = ?1",
                    params![sender_seq, new_seq],
                )?;
                renumber_row(tx, &kind, &id, (&device, sender_seq), (&device, new_seq))?;
            }
            Queued::Held(row, schema, release) => {
                tx.execute("DELETE FROM sync_held WHERE sender_seq = ?1", params![row.sender_seq])?;
                let envelope = match schema {
                    Some(schema) => reseal(&row.envelope, schema).map_err(protocol_error)?.bytes,
                    None => row.envelope,
                };
                let header = Envelope::decode(&envelope).map_err(protocol_error)?.header;
                let Some(home) = Home::of(tx, &header)? else {
                    super::delete_empty_cohort(tx, &row.commit_id)?;
                    continue;
                };
                let sender_seq = next;
                next += 1;
                tx.execute(
                    r#"
                    INSERT INTO sync_outbox (sender_seq, kind, id, group_name, commit_id, envelope, digest, in_flight)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0)
                    "#,
                    params![
                        sender_seq,
                        header.kind.as_wire(),
                        header.id,
                        header.group.map(|group| group.as_wire()),
                        row.commit_id,
                        envelope,
                        digest(&envelope).0.as_slice()
                    ],
                )?;
                home.renumber(tx, &header, &device, sender_seq)?;
                let hlc = i64::try_from(header.stamp.hlc.raw()).map_err(protocol_error)?;
                let cohort = match release {
                    Release::Consumed => {
                        r#"
                        INSERT INTO sync_cohorts (commit_id, state, hlc, stamp_device, has_consumed)
                        VALUES (?1, 'fixed', ?2, ?3, 1)
                        ON CONFLICT (commit_id) DO UPDATE SET state = 'fixed', has_consumed = 1
                        "#
                    }
                    Release::Waited => {
                        r#"
                        INSERT INTO sync_cohorts (commit_id, state, hlc, stamp_device, has_consumed)
                        VALUES (?1, 'fixed', ?2, ?3, 1)
                        ON CONFLICT (commit_id) DO NOTHING
                        "#
                    }
                };
                tx.execute(cohort, params![row.commit_id, hlc, header.stamp.device.0.as_slice()])?;
                released += 1;
            }
        }
    }
    tx.execute("UPDATE sync_state SET next_sender_seq = ?1 WHERE id = 1", params![next])?;
    Ok(released)
}

/// The row a held write lives in: a tombstone, the origin of a create or immutable row, or a group's register.
enum Home {
    Tombstone,
    Origin,
    Register,
}

impl Home {
    /// Where the write lives while that row still holds its stamp. A row with another stamp was overwritten since,
    /// so the held write would only come back `stale`; a missing one was deleted.
    fn of(conn: &Connection, header: &Header) -> Result<Option<Home>, AppError> {
        let (kind, id) = (header.kind.as_wire(), header.id.as_str());
        let stamp = |sql: &str, params: &[&dyn ToSql]| {
            conn.query_row(sql, params, |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, Vec<u8>>(1)?))
            })
            .optional()
        };
        let (home, stored) = match header.group {
            None => (
                Home::Tombstone,
                stamp(
                    "SELECT hlc, stamp_device FROM sync_tombstones WHERE kind = ?1 AND id = ?2",
                    &[&kind, &id],
                )?,
            ),
            Some(group @ (Group::Create | Group::Row)) => (
                Home::Origin,
                stamp(
                    "SELECT hlc, stamp_device FROM sync_origins WHERE kind = ?1 AND id = ?2 AND group_name = ?3",
                    &[&kind, &id, &group.as_wire()],
                )?,
            ),
            Some(group) => (
                Home::Register,
                stamp(
                    "SELECT hlc, stamp_device FROM sync_stamps WHERE kind = ?1 AND id = ?2 AND group_name = ?3",
                    &[&kind, &id, &group.as_wire()],
                )?,
            ),
        };
        let is_current = stored.is_some_and(|(hlc, device)| {
            u64::try_from(hlc).is_ok_and(|hlc| hlc == header.stamp.hlc.raw())
                && device.as_slice() == header.stamp.device.0.as_slice()
        });
        Ok(is_current.then_some(home))
    }

    fn renumber(&self, conn: &Connection, header: &Header, device: &[u8], sender_seq: i64) -> Result<(), AppError> {
        let (kind, id) = (header.kind.as_wire(), header.id.as_str());
        let group = header.group.map(|group| group.as_wire());
        match self {
            Home::Tombstone => conn.execute(
                "UPDATE sync_tombstones SET sender = ?1, sender_seq = ?2 WHERE kind = ?3 AND id = ?4",
                params![device, sender_seq, kind, id],
            )?,
            Home::Origin => conn.execute(
                "UPDATE sync_origins SET sender = ?1, sender_seq = ?2 WHERE kind = ?3 AND id = ?4 AND group_name = ?5",
                params![device, sender_seq, kind, id, group],
            )?,
            Home::Register => conn.execute(
                "UPDATE sync_stamps SET sender = ?1, sender_seq = ?2 WHERE kind = ?3 AND id = ?4 AND group_name = ?5",
                params![device, sender_seq, kind, id, group],
            )?,
        };
        Ok(())
    }
}

/// How the file stands against its own device record (`PROTOCOL.md` §Devices).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Standing {
    Current,
    Behind,
    /// The record has consumed seqs after the last one this file saw consumed. Unless the server's receipts for
    /// `after < seq <= last_sender_seq` are all this file's own rows in flight, another copy pushed them.
    Unaccounted {
        after: u64,
    },
}

/// Compares the file with the `last_sender_seq` the caller read from its device record.
///
/// A row in flight is not a sign: it went out before, and its retry is a replay or comes back `seq_reused`.
pub fn standing(db: &Database, last_sender_seq: u64) -> Result<Standing, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let (is_behind, observed): (bool, u64) = conn.query_row(
                r#"
                SELECT ?1 >= s.next_sender_seq
                    OR EXISTS (SELECT 1 FROM sync_outbox WHERE in_flight = 0 AND sender_seq <= ?1),
                    s.last_observed_server_seq
                FROM sync_state s WHERE s.id = 1
                "#,
                params![last_sender_seq],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            Ok(if is_behind {
                Standing::Behind
            } else if last_sender_seq > observed {
                Standing::Unaccounted { after: observed }
            } else {
                Standing::Current
            })
        })
    })
}

/// Whether any of these receipts of the file's own sender is not one of its rows in flight, by seq and digest.
///
/// WHY: a seq the file numbered and then dropped, as when a second save replaced an unsent row, has no receipt;
/// a receipt that matches no row in flight was pushed by another copy of the file.
pub fn has_foreign_receipt(db: &Database, receipts: &[(u64, [u8; 32])]) -> Result<bool, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            for (sender_seq, digest) in receipts {
                if !is_in_flight(conn, *sender_seq, digest)? {
                    return Ok(true);
                }
            }
            Ok(false)
        })
    })
}

pub(super) fn is_in_flight(conn: &Connection, sender_seq: u64, digest: &[u8; 32]) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM sync_outbox WHERE sender_seq = ?1 AND digest = ?2 AND in_flight = 1)",
        params![sender_seq, digest.as_slice()],
        |row| row.get(0),
    )?)
}

pub(super) const REFUSED_ROWS: &str = r#"
    UPDATE sync_outbox SET in_flight = 0
    WHERE commit_id = ?1 AND commit_id IN (SELECT commit_id FROM sync_cohorts WHERE state = 'uncertain')
"#;

/// Handles an error reply to a push, which consumed nothing (`PROTOCOL.md` §Push outcomes).
pub fn push_refused(db: &Database, batch: &Batch) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            for commit_id in batch_commits(tx, batch)? {
                // INVARIANT: only a cohort sent for the first time returns to `local`. A fixed cohort's rows stay in
                // flight, since an earlier lost push may have consumed them.
                tx.execute(REFUSED_ROWS, params![commit_id])?;
                settle_cohort(tx, &commit_id, "local")?;
            }
            Ok(())
        })
    })
}

pub(super) const UNCONSUMED: &str = r#"
    SELECT c.commit_id FROM sync_cohorts c
    WHERE c.state = 'fixed' AND c.has_consumed = 0 AND c.hlc > ?2
      AND NOT EXISTS (SELECT 1 FROM sync_outbox o WHERE o.commit_id = c.commit_id AND o.sender_seq <= ?1)
"#;

/// After a push refused for a stamp ahead of the server, returns to `local` every `fixed` cohort stamped above
/// `ahead_of` that no push consumed, and takes its rows out of flight; returns how many (`PROTOCOL.md` §Cohorts).
///
/// INVARIANT: a cohort with a consumed member, or with a row at or below the record's `last_sender_seq`, keeps its
/// stamp. The server had consumed no seq above `last_sender_seq` when the record was read, so only the others are
/// known never to have been consumed, and a re-stamp cannot split them from a sibling the space holds.
pub fn unfix_unconsumed(db: &Database, last_sender_seq: u64, ahead_of: Hlc) -> Result<usize, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let bound = i64::try_from(ahead_of.raw()).map_err(protocol_error)?;
            tx.execute(
                &format!("UPDATE sync_outbox SET in_flight = 0 WHERE commit_id IN ({UNCONSUMED})"),
                params![last_sender_seq, bound],
            )?;
            Ok(tx.execute(
                &format!("UPDATE sync_cohorts SET state = 'local' WHERE commit_id IN ({UNCONSUMED})"),
                params![last_sender_seq, bound],
            )?)
        })
    })
}

/// The highest stamp of a write in the outbox, which every push of the whole outbox must get past the server.
pub fn highest_pending_hlc(db: &Database) -> Result<Option<Hlc>, AppError> {
    throw_known_error(error_codes::DB_GET, || {
        db.with_conn(|conn| {
            let hlc: Option<i64> = conn.query_row(
                r#"
                SELECT MAX(c.hlc) FROM sync_cohorts c
                WHERE EXISTS (SELECT 1 FROM sync_outbox o WHERE o.commit_id = c.commit_id)
                "#,
                [],
                |row| row.get(0),
            )?;
            hlc.map(|hlc| u64::try_from(hlc).map(Hlc::from_raw).map_err(protocol_error))
                .transpose()
        })
    })
}

/// Handles a push with no complete reply: any member may have been consumed, so every cohort it carried keeps its
/// stamp, and its rows stay in flight for the same bytes to go out again.
pub fn push_lost(db: &Database, batch: &Batch) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            for commit_id in batch_commits(tx, batch)? {
                settle_cohort(tx, &commit_id, "fixed")?;
            }
            Ok(())
        })
    })
}

fn batch_commits(conn: &Connection, batch: &Batch) -> Result<Vec<Vec<u8>>, AppError> {
    let mut commits: Vec<Vec<u8>> = Vec::new();
    for item in &batch.items {
        let commit_id: Option<Vec<u8>> = conn
            .query_row(
                "SELECT commit_id FROM sync_outbox WHERE sender_seq = ?1",
                params![item.sender_seq],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(commit_id) = commit_id.filter(|commit_id| !commits.contains(commit_id)) {
            commits.push(commit_id);
        }
    }
    Ok(commits)
}

/// Moves an `uncertain` cohort to `state`, or deletes the cohort once no outbox row is left in it.
pub(super) fn settle_cohort(conn: &Connection, commit_id: &[u8], state: &str) -> Result<(), AppError> {
    conn.execute(
        "UPDATE sync_cohorts SET state = ?2 WHERE commit_id = ?1 AND state = 'uncertain'",
        params![commit_id, state],
    )?;
    super::delete_empty_cohort(conn, commit_id)
}

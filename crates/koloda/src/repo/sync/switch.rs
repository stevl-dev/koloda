//! Switching a file to a new device id: after a fork, or when a detached file re-attaches
//! (`crates/koloda-sync-proto/PROTOCOL.md` §Behind its own record, §Re-attach).
//!
//! Receipts of the old sender tell which pending writes the server already took; everything else moves to the new
//! sender, behind the writes the space held for the old one, and cohorts no receipt touched take the new device id at
//! the time they have.

use std::collections::HashSet;

use koloda_sync_proto::envelope::{digest, Envelope};
use koloda_sync_proto::hlc::DeviceId;
use koloda_sync_proto::payload::reseal;
use koloda_sync_proto::registry::{allow, Kind, FIRST_SCHEMA};
use koloda_sync_proto::transport::Receipt;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use super::outbox::{mark_consumed, requeue_consumed, settle_item, BatchItem};
use super::rebase::open_barrier;
use super::repair::Starter;
use super::restamp::step_local_cohorts;
use super::{protocol_error, renumber_row, Changed, SPACE_SCHEMA_REASON};
use crate::app::db::Database;
use crate::app::error::{error_codes, throw_known_error, AppError};

/// Moves the file to `new_device` in one transaction, and returns the kinds whose product rows a settled receipt
/// changed; `None` when the file left its space meanwhile, which changes nothing and which a re-attach never meets.
/// `receipts` are the old sender's, for its pending seqs at or below its `last_sender_seq`. With `is_rebase`, the
/// re-bootstrap barrier opens in the same transaction, so the new id never runs without it. A re-attach passes the
/// `server_url` its code was redeemed through, which may differ from the stored one, and its pending claim is cleared
/// with the switch that records it.
///
/// INVARIANT: the caller stores the new token first, so a crash leaves the file as it was or fully switched.
pub fn switch_device(
    db: &Database,
    new_device: Uuid,
    receipts: &[Receipt],
    starter: &Starter,
    is_rebase: bool,
    server_url: Option<&str>,
) -> Result<Option<Vec<Kind>>, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_transaction(|tx| {
            let (old, is_detached): (Vec<u8>, bool) = tx.query_row(
                "SELECT device_id, detached_at IS NOT NULL FROM sync_state WHERE id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            // INVARIANT: only a re-attach brings a detached file back. Leaving does not wait for a cycle, so it can come
            // while a fork calls the server, and the fork's switch would undo it.
            if is_detached && server_url.is_none() {
                return Ok(None);
            }
            let old = DeviceId(<[u8; 16]>::try_from(old.as_slice()).map_err(protocol_error)?);
            let mut changed = Changed::default();

            let accepted = settle_accepted(tx, receipts, old, starter, &mut changed)?;
            // WHY: a receipt does not name the images the server lacks, as the lost push reply did.
            if !accepted.is_empty() {
                tx.execute("UPDATE sync_state SET is_checking_attachments = 1 WHERE id = 1", [])?;
            }
            classify(tx, &accepted)?;
            move_pending(tx, old, new_device)?;
            tx.execute(
                r#"
                UPDATE sync_state
                SET device_id = ?1, last_observed_server_seq = 0, detached_at = NULL, detach_reason = NULL,
                    fork_nonce = NULL, server_url = COALESCE(?2, server_url)
                WHERE id = 1
                "#,
                params![new_device.as_bytes().as_slice(), server_url],
            )?;
            // INVARIANT: only a re-attach passes a server URL. A fork leaves alone a claim pending for another space.
            if server_url.is_some() {
                tx.execute("DELETE FROM sync_enrolling", [])?;
            }
            // INVARIANT: after the id swap and before the cohorts move, so the released writes take the new sender and
            // keep their stamps.
            requeue_consumed(tx)?;
            // INVARIANT: after the id swap, so the cohorts no receipt touched carry the new device. Two copies that
            // adopted the same remote stamp would otherwise mint identical stamps next.
            // WHY: they keep their time. At the current one, an old edit would beat a newer one made elsewhere, and a
            // create that another device already holds would rise above that device's edits of it.
            step_local_cohorts(tx)?;
            if is_rebase {
                open_barrier(tx)?;
            }
            Ok(Some(changed.0))
        })
    })
}

/// The nonce of a fork that has not switched yet. The pending token for it lives in the secret store, written
/// before this nonce.
pub fn stored_fork_nonce(db: &Database) -> Result<Option<[u8; 16]>, AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            let nonce: Option<Vec<u8>> =
                conn.query_row("SELECT fork_nonce FROM sync_state WHERE id = 1", [], |row| row.get(0))?;
            nonce
                .map(|nonce| <[u8; 16]>::try_from(nonce.as_slice()).map_err(protocol_error))
                .transpose()
        })
    })
}

/// Stores `nonce` as the fork in progress, replacing one whose pending token is gone.
pub fn store_fork_nonce(db: &Database, nonce: [u8; 16]) -> Result<(), AppError> {
    throw_known_error(error_codes::DB_UPDATE, || {
        db.with_conn(|conn| {
            conn.execute(
                "UPDATE sync_state SET fork_nonce = ?1 WHERE id = 1",
                params![nonce.as_slice()],
            )?;
            Ok(())
        })
    })
}

/// Settles every pending row whose receipt is of the same write, as the push reply that consumed it would have, and
/// returns the cohorts with a consumed member. Another write's receipt, or none, means the row was never accepted.
pub(super) fn settle_accepted(
    conn: &Connection,
    receipts: &[Receipt],
    old: DeviceId,
    starter: &Starter,
    changed: &mut Changed,
) -> Result<HashSet<Vec<u8>>, AppError> {
    let mut accepted = HashSet::new();
    for receipt in receipts {
        let envelope: Option<Vec<u8>> = conn
            .query_row(
                "SELECT envelope FROM sync_outbox WHERE sender_seq = ?1",
                params![receipt.sender_seq],
                |row| row.get(0),
            )
            .optional()?;
        let Some(envelope) = envelope else {
            continue;
        };
        if !is_same_write(&envelope, &receipt.digest)? {
            continue;
        }
        // WHY: the receipt proves the row went out, from this file or from a copy that held the same bytes.
        conn.execute(
            "UPDATE sync_outbox SET in_flight = 1 WHERE sender_seq = ?1",
            params![receipt.sender_seq],
        )?;
        let item = BatchItem {
            sender_seq: receipt.sender_seq,
            envelope,
        };
        accepted.insert(settle_item(conn, &item, receipt.outcome, old, starter, changed)?);
    }
    Ok(accepted)
}

/// Whether `accepted` is the digest of this row's write, sealed at any schema this app writes its group at.
///
/// WHY: a raise seals the rows not in flight again. A copy of the file that sent the row before the raise left a
/// receipt for its older bytes.
fn is_same_write(bytes: &[u8], accepted: &[u8; 32]) -> Result<bool, AppError> {
    if digest(bytes).0 == *accepted {
        return Ok(true);
    }
    let header = Envelope::decode(bytes).map_err(protocol_error)?.header;
    // INVARIANT: from the group's first schema, below which it has no form to seal.
    let since = allow(header.kind, header.group, header.op)
        .map_err(protocol_error)?
        .map_or(FIRST_SCHEMA, |spec| spec.since);
    for schema in since..=header.kind.spec().schema {
        if digest(&reseal(bytes, schema).map_err(protocol_error)?.bytes).0 == *accepted {
            return Ok(true);
        }
    }
    Ok(false)
}

// INVARIANT: classification is by cohort, never by envelope. A cohort with any consumed member keeps its stamp for
// good; splitting it would let a reset's blank scheduling take a newer stamp than its reset. A cohort whose rows all
// wait for their space's schema was never sent, so it stays and moves with the others.
fn classify(conn: &Connection, accepted: &HashSet<Vec<u8>>) -> Result<(), AppError> {
    for commit_id in accepted {
        mark_consumed(conn, commit_id)?;
    }
    conn.execute(
        r#"
        DELETE FROM sync_cohorts
        WHERE commit_id NOT IN (SELECT commit_id FROM sync_outbox)
          AND (has_consumed = 1 OR commit_id NOT IN (SELECT commit_id FROM sync_held WHERE reason = ?1))
        "#,
        params![SPACE_SCHEMA_REASON],
    )?;
    conn.execute(
        "UPDATE sync_cohorts SET state = CASE WHEN has_consumed = 1 THEN 'fixed' ELSE 'local' END",
        [],
    )?;
    Ok(())
}

/// Moves every pending row to `new_device`, out of flight, with the register, origin, or tombstone it wrote.
///
/// INVARIANT: `next_sender_seq` stays, so the sequence goes on. `sync_outbox` and `sync_held` never share a seq, since
/// a held row moves between them by its seq; numbering the outbox anew would give its rows the seqs of held ones. A
/// new sender has consumed nothing and its seqs only have to increase, so its first may be above 1.
fn move_pending(conn: &Connection, old: DeviceId, new_device: Uuid) -> Result<(), AppError> {
    let rows: Vec<(i64, String, String)> = conn
        .prepare("SELECT sender_seq, kind, id FROM sync_outbox")?
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
        .collect::<Result<_, _>>()?;
    for (seq, kind, id) in rows {
        renumber_row(
            conn,
            &kind,
            &id,
            (old.0.as_slice(), seq),
            (new_device.as_bytes().as_slice(), seq),
        )?;
    }
    conn.execute("UPDATE sync_outbox SET in_flight = 0", [])?;
    Ok(())
}

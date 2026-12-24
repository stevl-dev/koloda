-- WHY: a save that replaces a pending write, and each cohort a re-stamp or a device switch moves, asks which held writes
-- belong to the commit. A quota hold can hold the whole backfill, so a scan per commit would cost minutes on a large
-- file (crates/koloda-sync-proto/PROTOCOL.md, Cohorts).
CREATE INDEX IF NOT EXISTS sync_held_commit_id_idx ON sync_held (commit_id);

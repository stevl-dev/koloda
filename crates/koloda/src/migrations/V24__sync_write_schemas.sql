-- WHY: the schema the space writes each kind at, as JSON from the last device record. Capture seals at it, and a
-- group the space does not write yet waits in `sync_held` until a record shows it raised
-- (crates/koloda-sync-proto/PROTOCOL.md, Schema versions). Null until the first record.
ALTER TABLE sync_state ADD COLUMN write_schemas text;

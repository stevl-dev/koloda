-- WHY: a snapshot carries no row that was deleted before it. After a restore from an older backup such a row is back in
-- the space below the file's cursors, so the file has to know the `hot` head its last bootstrap finished on
-- (crates/koloda-sync-proto/PROTOCOL.md, Server restore). 0 for a file that never bootstrapped.
ALTER TABLE sync_state ADD COLUMN bootstrap_head_hot integer NOT NULL DEFAULT 0;
-- WHY: which existing files bootstrapped is not recorded. The cursor is at or above the head of any bootstrap, so a
-- restore costs a file that never did one full pull and misses nothing.
UPDATE sync_state SET bootstrap_head_hot = cursor_hot;

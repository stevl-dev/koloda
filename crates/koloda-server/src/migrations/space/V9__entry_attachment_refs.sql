-- Entries hold the content cards used to hold (crates/koloda-sync-proto/PROTOCOL.md, Attachments), so each ref names
-- the live entry that links the attachment through its `entries.content` head, or its `create` while it has none.
ALTER TABLE attachment_refs RENAME COLUMN card TO entry;

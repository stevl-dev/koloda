-- WHY: a fetch learns its attachment's mime and size from the media route before any bytes arrive, so the download
-- policy and the status can tell audio and video from images while they wait
-- (crates/koloda-sync-proto/PROTOCOL.md, Download). Null until known.
ALTER TABLE sync_attachment_queue ADD COLUMN mime text;
ALTER TABLE sync_attachment_queue ADD COLUMN size integer;

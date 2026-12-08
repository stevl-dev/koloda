-- Chunked media uploads under way (crates/koloda-sync-proto/PROTOCOL.md, Media routes). The bytes so far live in
-- attachments/<space>/.<id>.upload beside the stored files. `received` counts the bytes synced to disk, where the
-- next chunk starts; `written_at` is when the last one landed, and the collection pass removes an upload with no
-- chunk for a day. The row goes when the upload completes into `attachments`.
CREATE TABLE IF NOT EXISTS media_uploads (
    id text PRIMARY KEY,
    mime text NOT NULL,
    size integer NOT NULL,
    width integer,
    height integer,
    received integer NOT NULL,
    written_at integer NOT NULL
);

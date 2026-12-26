# Media Storage

## Ruling

- Card media is stored as attachment rows in the app's SQLite database on every host.
  The web host stores images alone; the desktop and phone hosts store audio and video too.
- An attachment's id is the lowercase hex SHA-256 of its bytes.
  The repo computes it; callers never supply an id.
  Adding the same bytes again keeps the existing row's metadata and bytes.
  Only its creation time moves forward, never back, so cleanup's grace counts from the latest add.
- Card content refers to an attachment as markdown: `![alt](attachment:<id>)`.
  Card content stays a plain markdown string per field.
  Nothing outside the text marks a card as having media.
- Metadata (mime, size, width, height, creation time) lives in `attachments`.
  Width and height are optional: they are set when the web editor decoded the image, and null otherwise.
  An image the desktop editor inserted, or one embedded from a link, has none.
- The host picks the store; metadata and refs never move.
  On the web host, an image's bytes live in `attachment_bytes`, keyed by the same id.
  On the desktop and phone hosts, every kind lives in files, one per attachment named by its id, in a folder beside
  the database file named `<database file name>.media`; their `attachment_bytes` table is unused.
  An in-memory database gets a temporary folder that goes with it.
- One byte-store module per host is the only code that writes attachment bytes, and the only code that names a
  stored file's path: `libs/db-sqlite/src/lib/attachment-bytes.ts` and `crates/koloda/src/repo/attachment_bytes.rs`.
  Viewers read a file by that path: desktop main streams it, and the phone's image view and players open it.
  On the web host, deleting an attachment row removes its bytes through the foreign-key cascade.
  A file is written whole under a temporary name and synced, then renamed to its id inside the transaction that
  inserts its row, before that transaction commits.
  The sweep removes a file after the transaction that deletes its row commits.
  It also removes files and staged files that no row names and are older than its cutoff, which covers a crash
  between the two.
  On a device still downloading its space, the sweep removes nothing: the entry that links a file may be on its way.
  A download sync has under way stays while its fetch is queued, since downloads are written without the lock.
  A row whose file is missing is unreadable, and adding the same bytes again restores the file.
- Both repos validate every add: the format comes from magic bytes, and the kind's size cap applies.
  SVG has none: it is told by its root element, `svg` in the SVG namespace, within the first 4096 bytes.
  Only the desktop and phone hosts take it; an image held in a database, the web host's or the assistant's, stays
  raster.
  The editor runs the same checks first, only for fast feedback.
  The web editor also decodes the image and refuses one that does not decode.
  That check is the web editor's alone, so an image stored another way may not decode.
  The desktop editor sends every file to the main process by path or in chunks and never reads an image whole.
- Card content is the only thing that keeps an attachment alive.
  Nothing else, such as conversation state, holds an attachment.
- Files attached in the assistant are a second store of the same shape: `conversation_attachments` and
  `conversation_attachment_bytes`, with the same hash ids.
  It holds images, PDF files, and text files.
  An image passes the validation of an image held in a database, except that AVIF is refused.
  A PDF is known by its magic bytes and has a larger cap.
  Text is any other non-empty UTF-8 without NUL bytes, under its own cap, stored as `text/plain`.
  Only an image has a width and height.
  It is device-local and never syncs (`docs/decisions/STORAGE-BUCKETS.md`).
  Conversation state refers to one as `conversation-attachment:<id>`, and only conversation state keeps it alive.
  The two stores never share a row: the same bytes in a card and in a conversation are stored once in each.
  The byte-store modules above are the only code that reads or writes either bytes table or names a stored file.

## Why

Data URLs bloat every card read and make the text unusable to edit.
Remote URLs break offline review, leave caching to the network, and leak each review to another site.
A content hash gives deduplication and stable cache keys without bookkeeping, and refs survive any move of the bytes.
Conversation files get their own store because cards sync and conversations do not.
In the card store, a conversation ref would have to keep a global row alive, and a sync path could carry it away.
Card media goes to files on desktop and the phone because a row of up to hundreds of megabytes is read whole and holds
the database lock while it is written, and players and image views want a file or a stream.
The folder gives up what one database file has: a copy of the database alone loses its media, and a file and its row
are not written in one transaction, so the sweep collects what a crash leaves.
The web host keeps images in its database: it has no folder of its own, and its images stay small.
Splitting metadata from bytes let the host pick the store without a content migration.

## Applies when

- Storing, reading, validating, or deleting attachment bytes or metadata on either host.
- Adding a media type, a byte store, or anything else that could keep an attachment alive.
- Changing how card content refers to media.

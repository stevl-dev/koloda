# Card audio and video

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, agents/RUST.md, agents/DB.md, agents/DEPENDENCIES.md, agents/DECISIONS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/specs/MEDIA.md, docs/specs/SYNC.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/MOBILE-HOST.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-sync/README.md, crates/koloda/src/repo/sync/README.md, crates/koloda-server/README.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, libs/native-host/README.md, apps/mobile/README.md, apps/electron/README.md, apps/electron/IPC.md
Flow: local

## Intent

Cards can hold audio and video, as they hold images today.
The user inserts an audio or video file into a markdown field, the app stores its own copy, sync carries it to the
user's other devices, and it plays in card preview, in lessons, and in the phone's card view.

Language decks need sound.
Anki decks carry audio that an importer has to keep.

Done when:

- an MP3, M4A/AAC, Ogg, or WAV file inserted into a markdown field plays in preview and in lessons on desktop and
  in the phone's card view;
- a video file inserted the same way plays there too, at a size that sync carries without the 16 MiB body cap;
- each one reaches a second device through sync and plays there, offline;
- `docs/specs/MEDIA.md` and `docs/specs/SYNC.md` describe them.

Provenance: the backlog brief `tasks/backlog/card-audio-video.md`, read at `main` `0af3feb3`.

## Scope

In:

- **Formats by magic bytes, on both hosts.**
  Today only images are accepted: `ATTACHMENT_MIMES` and `sniffImageMime` in `libs/srs/src/lib/attachments.ts`, and
  `sniff_image_mime` in `crates/koloda/src/domain/attachments.rs`.
  Their callers: `libs/core-react/src/lib/image-files.ts`, `libs/db-sqlite/src/lib/attachments.ts`,
  `libs/srs-react/src/lib/cards/card-content-text-area.tsx` (`acceptedFileTypes`).
  `attachments.mime` is free text and `width` and `height` are nullable, so an audio row needs no SQL migration.
  The Rust `Attachment.mime` TS union is held in step by `libs/native-host/src/lib/generated-types.test.ts`.
- **Large video, end to end.**
  - A file-backed byte store for large media on the hosts that take video.
    `docs/decisions/MEDIA-STORAGE.md` already allows it: one byte-store module per host
    (`libs/db-sqlite/src/lib/attachment-bytes.ts`, `crates/koloda/src/repo/attachment_bytes.rs`) is replaced, and it
    takes over deletion from the foreign-key cascade.
  - Sync transfers larger than one request.
    Today `MAX_ATTACHMENT_BYTES` is 5 MiB and `ATTACHMENT_MIMES` lists the images
    (`crates/koloda-sync-proto/src/transport.rs:54`); a body is at most 16 MiB and a page 8 MiB.
    `PROTOCOL.md` (§Download) already says resumable transfers (`Range`, `Content-Range`) may come back for larger
    media; `tasks/archive/sync-attachments.md` dropped them for images only.
    The server already keeps attachment bytes as files (`crates/koloda-server/src/attachments.rs`, `store`), and
    checks the mime and the size cap on upload (`check`).
  - Playback that streams from the store and can seek, rather than loading the whole file into a Blob.
    Today the renderer fetches every attachment's bytes whole (`libs/srs-react/src/lib/lessons/use-attachment-images.ts`).
- **Syntax.** A reference stays `![alt](attachment:<id>)`; the renderer picks an image, an audio player, or a video
  player from the stored mime.
  Sync finds refs by the `attachment:` prefix whatever the syntax (`crates/koloda/src/repo/attachments.rs:109`),
  so capture does not change.
- **Playback.** An inline player with its own controls, in card preview, lessons, and the phone's card view.
  Nothing plays on its own, and there is no replay hotkey.
  - Desktop and web: `libs/srs-react/src/lib/lessons/lesson-card-field-markdown.tsx` and the attachment hook beside it.
  - Phone: `apps/mobile/src/cards/card-markdown.tsx` and `card-image.tsx`, with a native player
    (for example `expo-audio` and `expo-video`; adding them follows `agents/DEPENDENCIES.md`).
  - A missing or unreadable file shows its alt text, as an image does.
- **Where a reference shows without playing**: the card editor (raw text, unchanged), the cards table
  (`libs/srs-react/src/lib/cards/cards-table-cell-content.tsx` shows an image icon today), assistant messages (alt
  text, unchanged).
- **Downloads on the phone**: the "Download images" policy (`crates/koloda-sync/src/images.rs`, `docs/specs/SYNC.md`
  §Platform Availability) and how it treats audio and video.
- **Cleanup**: the unreferenced-attachment sweep removes audio and video, including files in the new store.
- **Rollout with older servers and apps** (question 7).
- **Docs**: `docs/specs/MEDIA.md` (its §Scope says audio and video are not supported), `docs/specs/SYNC.md`,
  `docs/decisions/MEDIA-STORAGE.md`, `crates/koloda-sync-proto/PROTOCOL.md` (§Attachments, §Transport, §Rulings).

Out:

- Recording the user's own voice, as Anki does.
- Autoplay, a replay hotkey, and a setting for either.
- An Anki importer.
- Transcoding, resizing, or trimming a file; the app stores the original unchanged.
- Inserting media on the phone; it has no card editor.

## Open questions

- [x] 1. Audio only first, or both together? — both, with large video.
  The task takes the whole backlog item.
- [x] 2. Markdown syntax for a reference? — reuse `![alt](attachment:<id>)` and render by the stored mime.
  `docs/decisions/MEDIA-STORAGE.md` already rules that form, so no decision change is needed for it.
- [x] 3. Playback in lessons? — manual only: an inline player with a play button.
  No autoplay, no replay hotkey, and no setting.
- [x] 4. Audio formats? — MP3, M4A/AAC, Ogg (Opus and Vorbis), and WAV.
- [ ] 5. Video formats? — open.
  Candidates are MP4 (H.264 with AAC) and WebM (VP8, VP9, or AV1 with Opus or Vorbis).
  Each must play in Electron's Chromium and on Android; H.264 and AAC in Electron depend on its bundled ffmpeg,
  to be read in the installed version before relying on it.
- [ ] 6. Size caps? — open.
  Images stay at 5 MiB.
  Does audio keep 5 MiB (about 5 minutes of MP3 at 128 kbit/s) or get its own cap?
  What is the video cap?
  Server quotas count attachment bytes (`PROTOCOL.md` §Quotas), so the cap bounds how fast one space fills.
- [ ] 7. Rollout with an older server or an older app? — open.
  Self-hosted servers update apart from the apps.
  - An older server refuses an audio or video upload with `bad_request` (wrong mime) or `too_large`.
    The device treats both as refused for good and drops the upload
    (`crates/koloda-sync/src/attachments.rs:273`, `is_refused_for_good`).
    Other devices then wait on `404` with backoff up to 6 hours, and no push reports the bytes missing again.
  - An older app fetches the file, fails its own validation, and drops the fetch.
    After it updates, nothing queues the fetch again, so the card shows alt text on that device.
  Options include requiring the server to update first with a version signal the device reads, keeping a refused
  upload queued instead of dropping it, and a one-time scan after an update that queues fetches for linked ids with
  no local row, like the scan after a server restore (`PROTOCOL.md` §Download).
- [ ] 8. Which attachments go to the file-backed store? — open.
  By a size threshold, by kind (video only, or all audio and video), or all attachments.
  `docs/decisions/MEDIA-STORAGE.md` (§Why) names keeping bytes atomic with card writes and inside one backup as a
  reason for the database store; a file store gives that up for what it holds.
  The flows that copy or replace the local database (joining with Replace, restore, fork) must carry the files.
- [ ] 9. Which apps take video? — open.
  The web demo keeps its data in browser SQLite and has no sync.
  `docs/decisions/APP-ROLES.md` allows product-only features, so video could be desktop and phone only.
- [ ] 10. How does the desktop serve a large file to its player? — open.
  For example a custom protocol in Electron's main process that answers `Range` requests from the file store,
  which changes `apps/electron/IPC.md`.
  Inserting a large file also should not pass its whole bytes through the renderer.
- [ ] 11. Does the phone's "Download images" policy cover audio and video, and is it renamed? — open.
  Video on mobile data may want its own default.
- [ ] 12. What does the cards table show for audio and video? — open.
  The image icon for every attachment, or an icon per kind, which needs each referenced attachment's mime per row.
- [ ] 13. Which insertion paths take audio and video? — open.
  Today an image can be pasted, dropped, picked with the insert image button, or embedded from a pasted link
  (desktop).
  The button's label and the link embed are the ones in doubt.

## Plan

To be written.

## Outcome

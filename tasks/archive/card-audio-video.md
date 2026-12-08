# Card audio and video

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, agents/RUST.md, agents/DB.md, agents/DEPENDENCIES.md, agents/DECISIONS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/specs/MEDIA.md, docs/specs/SYNC.md, docs/specs/CARDS.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/MOBILE-HOST.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-sync/README.md, crates/koloda/src/repo/sync/README.md, crates/koloda-server/README.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, libs/native-host/README.md, apps/mobile/README.md, apps/electron/README.md, apps/electron/IPC.md, libs/native-ipc/README.md, agents/ADD-HOST-COMMAND.md, docs/decisions/CACHE-REFRESH.md, docs/specs/LESSONS.md
Flow: local

## Intent

Cards can hold audio and video, as they hold images today.
The user inserts an audio or video file into a markdown field, the app stores its own copy, sync carries it to the
user's other devices, and it plays in card preview, in lessons, and in the phone's card view.

Language decks need sound.
Anki decks carry audio that an importer has to keep.

Done when, on desktop and in the phone's card view:

- an MP3, M4A/AAC, Ogg, or WAV file of up to 50 MiB, inserted into a markdown field on desktop, plays in card
  preview and in lessons;
- an MP4, WebM, or MOV file of up to 500 MiB plays there the same way, and can seek;
- each one reaches a second device through sync and plays there, offline;
- the web demo refuses audio and video with a clear error and keeps images as today;
- `docs/specs/MEDIA.md` and `docs/specs/SYNC.md` describe them.

Provenance: the backlog brief `tasks/backlog/card-audio-video.md`, read at `main` `0af3feb3`.

## Scope

In:

- **Formats by magic bytes** (questions 4, 5): audio MP3, M4A/AAC, Ogg, WAV; video MP4, WebM, MOV.
  Today only images are accepted: `ATTACHMENT_MIMES` and `sniffImageMime` in `libs/srs/src/lib/attachments.ts`, and
  `sniff_image_mime` in `crates/koloda/src/domain/attachments.rs`.
  Their callers: `libs/core-react/src/lib/image-files.ts`, `libs/db-sqlite/src/lib/attachments.ts`,
  `libs/srs-react/src/lib/cards/card-content-text-area.tsx` (`acceptedFileTypes`).
  `attachments.mime` is free text and `width` and `height` are nullable, so an audio row needs no SQL migration.
  The Rust `Attachment.mime` TS union is held in step by `libs/native-host/src/lib/generated-types.test.ts`.
- **Caps** (question 6): images 5 MiB, audio 50 MiB, video 500 MiB, the same on the device and the server.
- **A file store for audio and video** (question 8), in `crates/koloda`, used by desktop and the phone.
  Images stay in `attachment_bytes`.
  `docs/decisions/MEDIA-STORAGE.md` already allows a file-backed store that takes over deletion from the
  foreign-key cascade; `crates/koloda/src/repo/attachment_bytes.rs` is today the only code that touches bytes.
  The flows that copy or replace the local database (joining with Replace, restore, fork) carry the files.
- **Chunked sync transfer on new routes** (questions 6, 7).
  Today `MAX_ATTACHMENT_BYTES` is 5 MiB and `ATTACHMENT_MIMES` lists the images
  (`crates/koloda-sync-proto/src/transport.rs:54`); a body is at most 16 MiB and a page 8 MiB.
  `PROTOCOL.md` (§Download) already says resumable transfers (`Range`, `Content-Range`) may come back for larger
  media; `tasks/archive/sync-attachments.md` dropped them for images only.
  The server already keeps attachment bytes as files (`crates/koloda-server/src/attachments.rs`, `store`), and
  checks the mime and the size cap on upload (`check`).
  The existing attachment `PUT` and `GET` stay images-only, and the `GET` answers `not_found` for audio and video.
  A waiting audio or video transfer holds back no image transfer.
- **Desktop streaming and insertion** (question 10): a privileged scheme in Electron's main process that serves
  the file store with `Range`, a file-path insert for dropped and picked files, and chunked IPC for pasted data.
  Today the renderer fetches every attachment's bytes whole (`libs/srs-react/src/lib/lessons/use-attachment-images.ts`).
- **Insertion** (question 13): drop, pick, and paste take audio and video; the insert button's label names files.
  Embedding from a link stays images-only.
- **Syntax** (question 2): a reference stays `![alt](attachment:<id>)`; the renderer picks an image, an audio
  player, or a video player from the stored mime.
  Sync finds refs by the `attachment:` prefix whatever the syntax (`crates/koloda/src/repo/attachments.rs:109`),
  so capture does not change.
- **Playback** (question 3): an inline player with its own controls, in card preview, lessons, and the phone's card
  view.
  Nothing plays on its own, and there is no replay hotkey.
  - Desktop: `libs/srs-react/src/lib/lessons/lesson-card-field-markdown.tsx` and the attachment hook beside it.
  - Phone: `apps/mobile/src/cards/card-markdown.tsx` and `card-image.tsx`, with a native player
    (for example `expo-audio` and `expo-video`; adding them follows `agents/DEPENDENCIES.md`).
  - A missing or unreadable file shows its alt text, as an image does.
- **Where a reference shows without playing**: the card editor (raw text, unchanged), the cards table (an icon per
  kind, question 12), assistant messages (alt text, unchanged).
- **Downloads on the phone** (question 11): a new "Download audio and video" setting beside "Download images"
  (`crates/koloda-sync/src/images.rs`, `docs/specs/SYNC.md` §Platform Availability).
- **Cleanup**: the unreferenced-attachment sweep removes audio and video, including their files.
- **Docs**: `docs/specs/MEDIA.md` (its §Scope says audio and video are not supported), `docs/specs/SYNC.md`,
  `docs/decisions/MEDIA-STORAGE.md`, `crates/koloda-sync-proto/PROTOCOL.md` (§Attachments, §Transport, §Rulings).

Out:

- Audio and video in the web demo (question 9).
- Embedding audio or video from a pasted link (question 13).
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
- [x] 5. Video formats? — MP4, WebM, and QuickTime MOV.
  The installed Electron 44.5.1 bundles an ffmpeg with H.264, AAC, and MP3 decoders and the MP4 and WebM demuxers;
  VP8, VP9, and AV1 decode in Chromium itself.
  Magic bytes name the container, not the codec inside it.
  A container the app accepts can still hold a codec a player cannot decode, such as HEVC in a MOV on desktop;
  what the player shows then is part of the plan.
- [x] 6. Size caps? — images 5 MiB as today, audio 50 MiB, video 500 MiB.
  Both new caps pass the 16 MiB body cap, so audio needs the chunked transfer too, not only video.
  Server quotas count attachment bytes (`PROTOCOL.md` §Quotas), so one video can take a large share of a quota.
- [x] 7. Rollout with an older server or an older app? — new transfer routes for audio and video.
  The chunked transfer gets its own endpoints, and the existing `PUT` and `GET` of an attachment stay images-only.
  - An older app's `GET` of an audio or video file on a newer server answers `not_found`.
    The older app keeps the fetch queued (`fetch` in `crates/koloda-sync/src/attachments.rs` defers on `not_found`),
    and the updated app runs it from the same queue.
  - A newer app on an older server finds no such route.
    Its audio and video transfers wait until the server updates, and image transfers go on.
    Today a fetch answered with a `4xx` that is not a sync reply ends the cycle's transfers, so the plan must keep one
    waiting video from holding back the images.
  - No scan after an update is needed.
    A fetch the older app deferred may still wait out its backoff, up to 6 hours, after the update.
  Why the existing routes cannot simply widen, as of `main` `0af3feb3` (self-hosted servers update apart from the apps):
  - An older server refuses an audio or video upload with `bad_request` (wrong mime) or `too_large`.
    The device treats both as refused for good and drops the upload
    (`crates/koloda-sync/src/attachments.rs:273`, `is_refused_for_good`).
    Other devices then wait on `404` with backoff up to 6 hours, and no push reports the bytes missing again.
  - An older app that fetched the file would fail its own validation and drop the fetch.
    After it updates, nothing would queue the fetch again.
  - Reply bodies reject unknown keys, and an older app stops on a reply it cannot decode (`PROTOCOL.md` §Bodies),
    so a server capability field in an existing reply would stop every older app.
- [x] 8. Which attachments go to the file-backed store? — by kind: every audio and video file goes to the file
  store, and images stay in the database as today.
  Players always stream from a file, and the image paths do not change.
  `docs/decisions/MEDIA-STORAGE.md` (§Why) names keeping bytes atomic with card writes and inside one backup as a
  reason for the database store; a file store gives that up for what it holds, and the decision changes to say so.
  The flows that copy or replace the local database (joining with Replace, restore, fork) must carry the files.
- [x] 9. Which apps take audio and video? — desktop and phone only; the web demo keeps images only.
  It refuses an audio or video file with a clear error, and has no file store in TypeScript.
  `docs/decisions/APP-ROLES.md` allows product-only features.
  The web demo keeps its data in browser SQLite and has no sync, so a reference reaches it only as pasted text.
- [x] 10. How does the desktop serve a large file to its player? — a custom protocol and file paths.
  Electron's main process serves a privileged scheme, such as `koloda-media://<id>`, from the file store and answers
  `Range` requests, so a player streams and seeks.
  A dropped or picked file passes its path, and Rust hashes and copies it; the renderer never reads its bytes.
  Pasted data streams to main over IPC in chunks.
  The app has no custom protocol or file-path channel yet (none in `apps/electron/src` or `libs/native-ipc/src` at
  `0af3feb3`); both change `apps/electron/IPC.md`.
- [x] 11. Does the phone's "Download images" policy cover audio and video? — no; a separate setting does.
  "Download images" stays as it is.
  A new "Download audio and video" setting under Settings → Sync offers the same three choices (Always, Not on mobile
  data, When shown) and defaults to Not on mobile data.
  It applies to this phone only, as the image setting does (`crates/koloda-sync/src/images.rs`, `ImagePolicy`).
- [x] 12. What does the cards table show for audio and video? — an icon per kind: image, audio, or video.
  The cell sees only the card's text (`libs/srs-react/src/lib/cards/cards-table-cell-content.tsx` splits it on
  `MARKDOWN_IMAGE_MARK`), so the table looks up the mimes its visible rows reference in one batch.
- [x] 13. Which insertion paths take audio and video? — drop, pick, and paste.
  The field's insert button takes them too, and its label changes from "Insert image" to name files in general.
  Paste covers a file copied in the file manager; raw audio or video data on the clipboard is rare.
  Embedding from a pasted link stays images-only.

## Plan

- [x] 1. Recognize audio and video formats on both hosts
  Goal: add the card media formats and caps as twin rules in TS and Rust, before any repo stores them.
  In `libs/srs/src/lib/attachments.ts`, add the audio mimes (`audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/wav`),
  the video mimes (`video/mp4`, `video/webm`, `video/quicktime`), and the card media mimes: images, audio, and video.
  Add a sniffer over all of them, a kind (`image`, `audio`, `video`) per mime, and the caps:
  audio 52,428,800 bytes and video 524,288,000 bytes; images keep 5,242,880.
  A cap check per kind returns `validation.attachments.too-large` for images (unchanged),
  `validation.attachments.audio-too-large`, or `validation.attachments.video-too-large`.
  Magic bytes:
  MP3 is an `ID3` tag or an MPEG audio frame sync;
  M4A is an ISO-BMFF `ftyp` box with major brand `M4A ` or `M4B `;
  MOV is `ftyp` with brand `qt  `;
  MP4 is `ftyp` with any other brand that marks neither AVIF (kept first, as today) nor HEIC;
  Ogg is `OggS`; WAV is `RIFF` with `WAVE` at offset 8;
  WebM is an EBML header (`1A 45 DF A3`) whose DocType is `webm`.
  `attachmentRowSchema.mime` takes every card media mime.
  `ATTACHMENT_MIMES` and `sniffImageMime` stay images only, for the editor and the web repo.
  The Rust twin is `crates/koloda/src/domain/attachments.rs`, with the same error codes in `error_codes`.
  `AddAttachmentData::validate` still accepts images only, so neither repo stores audio or video yet.
  Add the new messages per `agents/I18N.md`.
  Constraints: no repo, host, sync, or UI change.
  Twin comments name the other side, as the file's sniffers do.
  The format comes from magic bytes only.
  Done when: `cargo test -p koloda` and the `libs/srs` suite pass, with the same cases on both sides
  (`crates/koloda/tests/domain/attachments_tests.rs` and the `libs/srs` attachments tests):
  each format, a near miss for each (HEIC `ftyp`, RIFF AVI, a Matroska DocType that is not `webm`, a bare `0xFF`),
  and each cap at and past its boundary.
  Commit: Recognize audio and video formats on both hosts
  Depends on: none

- [x] 2. Define chunked media transfer in the sync protocol
  Goal: `crates/koloda-sync-proto` and `crates/koloda-sync-proto/PROTOCOL.md` define the media routes (question 7).
  Routes under `/v1/spaces/{space}/media/{id}` serve every card media kind, images included:
  - `GET …/media/{id}`: `mime`, `size`, optional `width` and `height`; `not_found` until a device uploads it.
  - `GET …/media/{id}/bytes?offset&length`: `bytes`, at most 8 MiB, from `offset`.
  - `POST …/media/{id}/upload` with `mime`, `size`, optional `width` and `height`: `offset`, the bytes the
    server holds of an unfinished upload (0 for a new one), or `stored` when the space already holds the file.
  - `PUT …/media/{id}/upload?offset` with `bytes`, at most 8 MiB: the server's `offset` after it.
    A chunk at another offset than the server holds writes nothing and answers the held offset,
    so a device that lost a reply resumes.
    The chunk that reaches `size` makes the server check the SHA-256 against `id`;
    a mismatch is `bad_request` and discards the upload.
  In `transport.rs`, add the media bodies and the constants: the audio and video caps, the media mimes, and the
  8 MiB chunk cap.
  `MAX_ATTACHMENT_BYTES` and `ATTACHMENT_MIMES` stay as they are for the image routes.
  The INVARIANT comment ties the new constants to `koloda`'s; extend the equality test at
  `crates/koloda/tests/domain/attachments_tests.rs:97`.
  PROTOCOL.md gains the routes in §Bodies, the wire in §Attachments, a ruling in §Rulings, and conformance cases.
  The ruling: the image `PUT` and `GET` stay images only, and the media routes carry the rest;
  §Bodies forbids widening an existing reply, since an older app stops on a key it does not know.
  Under E2EE (§E2EE) the media routes use `wire_id` as the image routes do.
  Constraints: no existing body, route, or golden fixture changes.
  Server and device behavior land in items 3, 5, and 6, each with its part of PROTOCOL.md.
  Load PROTOCOL.md by section, with §Rejected designs (`agents/INDEX.md`).
  Done when: `cargo test -p koloda-sync-proto` (the new bodies round-trip and reject unknown keys; the golden
  fixtures are unchanged), `cargo test -p koloda`, and `bun run check:docs`.
  Commit: Define chunked media transfer in the sync protocol
  Depends on: 1

- [x] 3. Serve chunked media transfers on the sync server
  Goal: `crates/koloda-server` implements the routes from item 2.
  An unfinished upload is a file in the space's data directory (`crates/koloda-server/README.md` §Data directory),
  with its mime, size, and last write time in the space database (a migration under
  `crates/koloda-server/src/migrations/space/`).
  The chunk that completes it is hashed, moved into the attachment store, and recorded as the image `PUT` records
  an upload today (`store` in `crates/koloda-server/src/attachments.rs`), which also releases waiting fetches (§Events).
  Reads answer a range from the stored file, never the whole file.
  The image `GET` answers `not_found` for a stored audio or video file, so an older app keeps its fetch queued.
  The image `PUT` keeps refusing audio and video.
  Quota usage counts stored bytes and unfinished uploads.
  Starting an upload is `507` while the space is over, unless the space already stores the file.
  The hourly collection pass also removes unfinished uploads with no chunk for 24 hours.
  Write the server's rules into PROTOCOL.md (§Quotas, §Lifetime, the image `GET` rule) and the README.
  Constraints: keep attachment collection by reference as it is (ruling 17).
  Done when: `cargo test -p koloda-server` covers an upload in several chunks, a resume after a lost reply, a wrong
  hash, a file over its cap, a space over quota, expiry, a ranged read, the image `GET` answering `not_found` for
  audio, and the image `PUT` refusing audio; `bun run check:docs`.
  Commit: Serve chunked media transfers on the sync server
  Depends on: 2

- [x] 4. Store card audio and video in files beside the database
  Goal: the Rust repo accepts audio and video and keeps their bytes in files (question 8).
  `crates/koloda/src/repo/attachment_bytes.rs` stays the only code that reads or writes attachment bytes.
  It gains a file backend for audio and video; images keep `attachment_bytes`.
  The folder sits beside the database file, named `<database file name>.media`, with one file per attachment named
  by its id; it comes from `Database::file_path()`.
  `Database::in_memory()` gets a temporary folder that goes with it.
  - Adding streams the source into `.<uuid>.part` while hashing it, syncs and renames it to `<id>`, and then inserts
    the row through `insert_attachment`, which keeps its re-add rule.
    A new `add_attachment_file(db, path)` adds a file on disk without reading it whole, and checks the cap from the
    file's size before reading.
    `add_attachment` with bytes takes audio and video too, under their caps.
  - A new `attachment_file_path(db, id)` returns the file for audio or video, or `None` for a missing row or file.
    `get_attachment_bytes` returns `None` for audio and video, so the host's `get_attachment`
    (`crates/koloda-host/src/commands.rs:199`) answers `null` and renderers show alt text until items 9 and 11.
  - The sweep deletes the file after the transaction that deletes its row commits.
    It also removes files and `.part` files with no row that are older than its cutoff, which covers a crash between.
  - A row whose file is missing counts as unreadable, as when a user copies the database without its folder.
  `validate` stays the image twin of `addAttachmentSchema`, so `store_fetched` keeps the image path;
  a new `validate_card_media` takes every card media kind; `validate_for_conversation` is unchanged.
  The TS type on the Rust `Attachment.mime` widens to the card media mimes (`generated-types.test.ts`).
  The phone's `attachment_file` (`apps/mobile/src-rust/src/lib.rs:368`) returns the stored file for audio and video
  instead of copying it into the cache.
  Update `docs/decisions/MEDIA-STORAGE.md` per `agents/DECISIONS.md`: the kind picks the store; the folder,
  deletion, and what the folder gives up next to one database file (§Why).
  Constraints: `libs/db-sqlite` is unchanged, so the web demo stays images only (question 9).
  No sync change; `store_fetched` and `upload_source` keep the image path until items 5 and 6.
  `attachments` already fits, so no schema change is expected; if one is needed, follow `agents/DB.md`.
  Done when: `cargo test -p koloda` covers adding audio and video from bytes and from a path, a re-add, a file past
  its cap refused without reading it, the sweep of rows, files, and orphans, and a missing file;
  the `libs/native-host` generated types test; `bun run check:docs`.
  Commit: Store card audio and video in files beside the database
  Depends on: 1

- [x] 5. Upload card audio and video in chunks
  Goal: `crates/koloda-sync` uploads audio and video over the media routes.
  `upload` in `crates/koloda-sync/src/attachments.rs` picks the route by the local mime:
  images keep the image `PUT`; audio and video start an upload and send 8 MiB chunks from the stored file
  (`attachment_file_path`, item 4), from the offset the server holds.
  `upload_source` in `crates/koloda/src/repo/sync/attachments.rs` stops loading audio and video whole.
  The cycle's byte budget (`spend_bytes`) counts each chunk, so a large upload spans cycles and resumes.
  A server without the media routes answers the start with a sync `not_found` (its `fallback`).
  The upload then waits, as one refused by a proxy does (`is_refused_by_proxy`), and holds back no other transfer;
  its backoff bounds the retries, so the engine keeps no memory of the server.
  Write the device's upload rules into PROTOCOL.md (§Upload) and `crates/koloda-sync/README.md`.
  Constraints: image uploads do not change.
  Done when: `cargo test -p koloda-sync` against the server harness covers a chunked upload, a resume after an
  interrupted cycle, and a server without the routes, where the audio upload stays queued and images still go;
  `cargo test -p koloda`; `bun run check:docs`.
  Commit: Upload card audio and video in chunks
  Depends on: 3, 4

- [x] 6. Download card audio and video in chunks
  Goal: a queued fetch learns its kind from the media route and downloads audio and video in chunks.
  A fetch of unknown kind asks the image `GET` first, as today, so an image costs one request on either server.
  Its `not_found` may be audio or video, so the fetch then asks `GET …/media/{id}`; a `not_found` there waits as
  today, since it cannot tell an older server from a file not uploaded yet.
  A fetch whose kind is known to be audio or video skips the image `GET`.
  The queue row records the mime and size once known: a migration adds nullable `mime` and `size` columns to
  `sync_attachment_queue` (`crates/koloda/src/migrations/`, per `agents/DB.md`), so item 7's policy and the status
  can tell kinds apart.
  An image downloads in one request, as today.
  Audio and video download by ranges into `.<id>.part` in the file store and resume from its length.
  At the end the device checks the hash and validates the file as a local add would (item 1),
  then stores it through item 4's file path.
  A file that fails either check is discarded and its fetch drops, as today.
  A fetch waits instead of starting when the volume lacks room for the file (`FreeSpace` in
  `crates/koloda-sync/src/disk.rs`).
  `not_found` and a card that went away behave as today.
  A fetch answered with a `4xx` that is not a sync reply waits and holds back no other transfer,
  so one video never stops the images.
  Write the device's download rules into PROTOCOL.md (§Download) and `crates/koloda-sync/README.md`.
  Constraints: image fetches keep their checks and backoff.
  Done when: `cargo test -p koloda-sync` and `cargo test -p koloda` cover a chunked fetch, a resume, a hash
  mismatch, the fallback on a server without the routes, an image fetched while a video waits, and a full disk;
  `bun run check:docs`.
  Commit: Download card audio and video in chunks
  Depends on: 4, 5

- [x] 7. Add a download setting for audio and video on the phone
  Goal: the phone gets "Download audio and video" beside "Download images" (question 11).
  `crates/koloda-sync/src/images.rs` keeps a second policy for audio and video, with the same three values,
  defaulting to Not on mobile data (`Unmetered`).
  A fetch whose kind is not known yet makes its metadata call under either policy, then waits under its kind's.
  A file a shown card asks for runs under When shown, as an image does.
  The host wire in `crates/koloda-host/src/sync.rs`, the façade, `apps/mobile/src/host/image-downloads.ts`
  (a second key, defaulting to `unmetered`), and a row under Settings → Sync carry it, with its copy per
  `agents/I18N.md`.
  The desktop sets no policy, so it fetches everything, as today.
  `docs/specs/SYNC.md` (§Platform Availability) describes the setting; check the bucket in
  `docs/decisions/STORAGE-BUCKETS.md` (device-local).
  Add its device check to `apps/mobile/README.md` (§Device checks).
  Constraints: the image setting and its default do not change.
  Done when: `cargo test -p koloda-sync` covers each policy per kind; a `crates/koloda-host` test covers the wire;
  the `apps/mobile` suite covers the setting; `bun run check:docs`.
  Commit: Add a download setting for audio and video on the phone
  Depends on: 6

- [x] 8. Insert audio and video into card fields on desktop
  Goal: dropping, picking, and pasting take audio and video on desktop (question 13).
  A `main-only` host command adds a file from a path through `add_attachment_file` (item 4), per
  `agents/ADD-HOST-COMMAND.md`.
  A media IPC channel takes the path of a dropped, picked, or pasted file; the preload gets the path with
  `webUtils.getPathForFile`.
  The channel reads only a regular file and never sends its bytes back.
  Pasted data with no path goes over a second channel in 8 MiB chunks into a `.part` file, then is added the same way.
  Both are in the `libs/native-ipc` contract and `apps/electron/IPC.md` (§Media).
  In the renderer, `libs/core-react/src/lib/image-files.ts` (or a sibling) sends an audio or video file down that
  path after sniffing its first bytes and checking its cap, for fast feedback (`docs/decisions/MEDIA-STORAGE.md`).
  Images keep their path and their decode check.
  `card-content-text-area.tsx` accepts the card media mimes on desktop, and the insert button's label names files.
  The reference is `![<alt>](attachment:<id>)`; rename `toAttachmentImageMarkdown` to fit.
  On web, an audio or video file shows an error that says audio and video need the desktop app.
  Embedding from a link stays images only: the host's `add_attachment` command takes images alone, as web's does,
  through a new `add_image_attachment`.
  `docs/specs/MEDIA.md` describes inserting audio and video, their formats and caps, and the web limit,
  and its §Scope stops saying they are not supported; keep the topic under the 16 KB help cap
  (`docs/decisions/SPECS-AS-ASSISTANT-HELP.md`).
  Constraints: the editor's image behavior does not change.
  Done when: the `libs/core-react`, `libs/srs-react`, and `apps/electron` suites cover routing by kind, a path
  insert, a chunked paste, a file past its cap, and the web error; `cargo test -p koloda-host`;
  `bun run check:docs`.
  Commit: Insert audio and video into card fields on desktop
  Depends on: 4

- [x] 9. Play card audio and video on desktop
  Goal: preview and lessons show an inline player that streams over a privileged scheme (questions 3 and 10).
  Electron's main process registers `koloda-media` as a privileged scheme (standard, secure, stream) before ready.
  Its handler resolves `koloda-media://<id>` to the stored file through the `main-only` host command
  `get_attachment_file` over `attachment_file_path`.
  It answers `Range` with `206` and the stored mime, a missing file with `404`, and an id that is not 64 lowercase
  hex characters with `400`.
  `apps/electron-react/index.html` adds `media-src koloda-media:` to its CSP.
  `apps/electron/IPC.md` gets the scheme.
  A renderer host command `get_attachments { ids }` returns metadata rows without bytes, with its twin in
  `libs/db-sqlite` and a query key per `docs/decisions/CACHE-REFRESH.md`.
  `libs/srs-react/src/lib/lessons/use-attachment-images.ts` looks up the field's refs.
  An image loads as today.
  Audio becomes `<audio controls preload="metadata">` and video `<video controls preload="metadata">` at most the
  field's width, both from `koloda-media://<id>`, labeled with the alt text.
  A missing row, or a player error such as a codec the desktop cannot decode, shows the alt text.
  A file sync brings in later appears as an image does (`fetchedAttachmentsAtom`).
  Nothing plays on its own.
  `markdownToHtml` still emits only `<img data-attachment-id>`; the hook makes the players, so no card text can
  inject a media element.
  A focused player must not take the lesson keys (`docs/specs/LESSONS.md` §Hotkeys).
  On web, an audio or video reference shows its alt text.
  `docs/specs/MEDIA.md` describes where audio and video play and what shows when they cannot.
  Constraints: image loading and its cache (`attachment-image-cache.ts`) do not change.
  Done when: the `libs/srs-react` suite covers a player per kind, alt text on a missing row and on an error, and a
  late arrival; the `apps/electron` suite covers the scheme handler (ranges, `206`, `404`, a bad id);
  `cargo test -p koloda-host`; the `libs/db-sqlite` suite; `bun run check:docs`.
  Commit: Play card audio and video on desktop
  Depends on: 4

- [x] 10. Show audio and video icons in the cards table
  Goal: a content cell shows an image, audio, or video icon per reference (question 12).
  The plain text the table shows replaces each reference with a mark that carries its id
  (`libs/srs/src/lib/markdown.ts:89`, `MARKDOWN_IMAGE_MARK`): U+FFFC, then one Private Use Area character per hex
  digit, so a typed search never matches the id; `splitAttachmentMarks` reads it back.
  `libs/srs-react/src/lib/cards/cards-table-cell-content.tsx` looks up the mimes of the visible rows' references in
  one batch with `get_attachments` (item 9).
  Each icon has its own accessible label; a reference with no row keeps the image icon.
  Add audio and video icons to `libs/ui` beside `ImageIcon`.
  `docs/specs/MEDIA.md` says what the table shows.
  Constraints: one batch per page of rows, not a query per cell.
  Done when: the `libs/srs`, `libs/ui`, and `libs/srs-react` suites cover each kind and a missing row;
  `bun run check:docs`.
  Commit: Show audio and video icons in the cards table
  Depends on: 9

- [x] 11. Play card audio and video on the phone
  Goal: the phone's card view plays audio and video (question 3).
  `apps/mobile/src/cards/card-markdown.tsx` lifts every attachment reference out of its run, as it does images.
  A media component beside `card-image.tsx` picks the player from the attachment's mime, read through the façade
  (`get_attachments`); a reference with no row goes the image's way until sync brings the row in.
  Audio plays with `expo-audio`, behind a play and pause button with its position.
  Video plays with `expo-video` in a view with native controls.
  Both read the stored file from `attachment_file` (item 4).
  A missing file shows its alt text and asks for it, as an image does, which item 7's When shown uses.
  A player error shows the alt text.
  Nothing plays on its own.
  Add `expo-audio` and `expo-video` at the Expo SDK 58 versions, per `agents/DEPENDENCIES.md`; they need a native
  build.
  `docs/specs/MEDIA.md` covers the phone, and `apps/mobile/README.md` (§Device checks) gains the playback checks.
  Constraints: card images on the phone do not change.
  The agent does not run the device checks; the Archive commit records them in the `tasks/DEFERRED.md` handoff for
  `apps/mobile`.
  Done when: the `apps/mobile` suite covers lifting audio and video, the player per kind, and alt text when missing;
  `cargo test -p koloda-mobile`; `bun run check:docs`.
  Commit: Play card audio and video on the phone
  Depends on: 4, 7

## Outcome

Cards hold audio (MP3, M4A, Ogg, WAV, up to 50 MiB) and video (MP4, WebM, MOV, up to 500 MiB) beside images.
Both hosts recognize the formats from the bytes, with twin sniffers and caps in `@koloda/srs` and `crates/koloda`.
On desktop, drop, paste, and the field's insert file button take them; main copies a file by its path, or a pasted
one in 8 MiB runs, so the renderer never holds it whole.
The host's bytes command stays images only, so link embedding does too, and the web demo refuses audio and video
with an error that says they need the desktop app.
The device stores them as files beside the database (`<db>.media`), swept with the rows.

Sync carries them over new chunked media routes, with a resumable upload and a ranged download, quotas counted on
the server, and a disk-room check on the device.
An image GET answered `not_found` asks the media route, so an old server or a file not uploaded yet just waits.
The phone gained a "Download audio and video" setting apart from images, Not on mobile data by default.

Desktop plays them in card preview and lessons from a `koloda-media://<id>` scheme that serves byte ranges, through
a main-only lookup, with `media-src` the only new CSP source; Space on a focused player still submits the card.
The cards table shows an image, audio, or video icon per reference, from one batch of rows per page.
The phone plays audio behind a play and pause button and video with native controls, through `expo-audio` and
`expo-video` (Expo SDK 58).

Not run: no app launched in this task.
The desktop checks and the phone's device checks were left for after landing, by the human's choice; both are
handoffs in `tasks/DEFERRED.md`, and the phone needs a native build for the two new packages.

Spec: docs/specs/CARDS.md, docs/specs/LESSONS.md, docs/specs/MEDIA.md, docs/specs/SYNC.md
Review: blocking 2 (CODE-DOCUMENTATION.md §Strict Commenting Rules, narration comments and untagged ones; FUNCTIONAL-SPECIFICATIONS.md §What a Functional Specification Is Not, the reference syntax quoted in MEDIA.md), both fixed
Change rounds: 0

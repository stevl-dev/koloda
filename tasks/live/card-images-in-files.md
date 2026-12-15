# Images in files, and larger media caps

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/MEDIA.md, docs/decisions/MEDIA-STORAGE.md, agents/DECISIONS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, agents/DB.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-server/README.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/electron/README.md, apps/electron/IPC.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/I18N.md
Flow: local

## Intent

Store every card image in the media folder on desktop and the phone, and raise the image and audio caps to 100 MiB.
Anki has no per-kind cap; its only limit is 100 MiB per media file for sync
(`MAX_INDIVIDUAL_MEDIA_FILE_SIZE` in Anki's `rslib/src/sync/media/mod.rs`).
Anki import (the `anki-import` backlog item) should bring every image Anki can sync, at full size,
and a 5 MiB cap would drop some.

Scheduled from the backlog brief `tasks/backlog/card-images-in-files.md`, read at `972de227`; provenance only.

Done when, on desktop and the phone:

- an image up to 100 MiB can be inserted in the card editor, and shows in the card view, a lesson, and the cards table;
- an audio file up to 100 MiB can be inserted; video stays at 500 MiB;
- an image of any size up to the cap syncs to another device and shows there;
- no image bytes are stored in SQLite: every image is a file in the media folder, as audio and video are;
- the web demo still stores images in its SQLite store, at 5 MiB.

What the code holds at `972de227`:

- Caps are twinned in three places:
  `crates/koloda/src/domain/attachments.rs` (`ATTACHMENT_MAX_BYTES` 5 MiB, `AUDIO_ATTACHMENT_MAX_BYTES` 50 MiB,
  `VIDEO_ATTACHMENT_MAX_BYTES` 500 MiB), `libs/srs/src/lib/attachments.ts` (the same three), and
  `crates/koloda-sync-proto/src/transport.rs` (`MAX_ATTACHMENT_BYTES`, `MAX_AUDIO_BYTES`, `MAX_VIDEO_BYTES`;
  `media_max_bytes(mime)` picks one per mime and already accepts image mimes on the chunked media routes).
  `apps/electron/src/media-ipc.ts` keeps its own twin of the image cap (for links and pastes) and of the video cap.
  `crates/koloda/tests/domain/attachments_tests.rs` asserts the Rust and proto caps are equal.
- The image cap is also the assistant's image cap: `validate` in the Rust domain and
  `apps/mobile/src/host/conversation-files.ts` check conversation images against `ATTACHMENT_MAX_BYTES`.
- Image bytes live in the `attachment_bytes` table (`crates/koloda/src/migrations/V3__attachments.sql`), written by
  `crates/koloda/src/repo/attachment_bytes.rs`, which also owns `conversation_attachment_bytes` and the media files.
  `add_attachment` in `crates/koloda/src/repo/attachments.rs` puts an image inline in the transaction and stages
  audio and video to a file first; `add_attachment_file` reads an image whole from disk.
  The sweep removes image bytes through the foreign-key cascade, and audio and video files after commit.
- Desktop shows an image by `get_attachment` (bytes, base64 across the host command) and a blob URL in
  `libs/srs-react/src/lib/lessons/attachment-image-cache.ts`.
  Audio and video are served over `koloda-media://<id>` from their file (`apps/electron/src/media-protocol.ts`).
- The phone's `attachment_file` (`apps/mobile/src-rust/src/lib.rs`) returns audio and video's stored path,
  and copies an image's bytes into a cache folder to give it a path.
- Sync uploads an image in one body over `/v1/spaces/<id>/attachments/<id>` (`UploadSource::Image`) and audio and
  video in 8 MiB chunks over `/v1/spaces/<id>/media/<id>` (`crates/koloda/src/repo/sync/attachments.rs`,
  `crates/koloda-sync/src/attachments.rs`).
  The server already stores both as files under the space (`crates/koloda-server/src/attachments.rs`, `media.rs`).
  The download queue splits images from other media by mime for the phone's two download policies.
- `docs/specs/MEDIA.md` (§Formats and Size) says an image can be at most 5 MB, an audio file 50 MB, and a video 500 MB.

Related backlog items: `card-svg-images` and `card-audio-formats` change the same mime lists and cap tables;
`anki-import` needs this first.

## Scope

In:

- Every image on desktop and the phone stored as a file in the media folder; the `attachment_bytes` table and its
  code deleted.
- Image and audio caps raised to 100 MiB in the Rust domain, the sync protocol, the server, `@koloda/srs`, and the
  desktop main process; video stays at 500 MiB.
- An image over 5 MiB syncs over the chunked media routes; one up to 5 MiB keeps the single-request image route.
  The routes' caps become per route.
- Desktop and phone editors accepting images up to the new cap.
- Showing large images on both platforms.
- `docs/decisions/MEDIA-STORAGE.md` and `docs/specs/MEDIA.md` updated with the changes that make them true.

Out:

- The web demo's storage: it keeps images in its SQLite store at 5 MiB, since it has no media folder and does not sync.
- Downscaling or recompressing images, on import or on insert.
- New formats (`card-svg-images`, `card-audio-formats`).
- Anki import itself (`anki-import`).

Decided in the brief, restated here so later sessions need not open it:

- On desktop and the phone, every image moves to the media folder, as audio and video are stored today.
  A 100 MiB row is read whole and holds the database lock, which is why audio and video left SQLite.
  The Rust `attachment_bytes` table and its code are deleted.
- No migration (`agents/BACKWARDS-COMPATIBILITY.md`).
- Images and audio are capped at 100 MiB; video stays at 500 MiB.
- An image up to 5 MiB keeps the single-request image route.
  A larger one uses the chunked media routes, which already carry images; their caps become per route.
- The web demo keeps images in its SQLite store at 5 MiB.
- The editor on desktop and the phone accepts images up to the new cap.
- Import does not downscale images.

The brief's area left out `libs/srs` (the TS caps), `apps/electron` (`media-ipc.ts`, `media-protocol.ts`), and
`crates/koloda-host` (`get_attachment`); the work touches them.

## Open questions

- [ ] 1. `docs/decisions/MEDIA-STORAGE.md` loses "keeping image bytes in the database keeps them atomic with card
  writes and inside one backup".
  How do its Ruling and Why read after the change? — open
- [ ] 2. How does the sync server check size per route and mime (`media_max_bytes` in
  `crates/koloda-sync-proto/src/transport.rs`)?
  Is the image route held at 5 MiB and the media routes at the kind's cap? — open
- [ ] 3. The phone caps decodes at Android's bitmap limit since `6febf929`.
  Memory for several large images in one lesson is untested.
  What check, or what limit, does this task add? — open
- [ ] 4. Desktop: what does this task do about decoding a 100 MiB image in the renderer,
  and about the cards table's thumbnails? — open
- [ ] 5. Desktop shows an image by sending its bytes base64 over the host command and making a blob URL.
  Do images move to `koloda-media://<id>`, as audio and video are served, and the blob cache go? — open
- [ ] 6. Desktop inserts an image by sending its bytes over `add_attachment`.
  Does a large image go through the path or the chunked paste of `media-ipc.ts`, as audio and video do?
  Above what size? — open
- [ ] 7. The phone copies each image into a cache folder to give it a path.
  Does it return the media-folder path directly, as for audio and video, and the cache go? — open
- [ ] 8. The assistant's image cap is the card image cap today.
  Does it stay at 5 MiB, under its own constant? — open
- [ ] 9. `@koloda/srs` exports one `ATTACHMENT_MAX_BYTES` that the web demo and the native editors share.
  How does the editor learn its host's image cap: a per-host constant, or a value the host gives? — open
- [ ] 10. Link embeds on desktop (`media-ipc.ts`) fetch an image up to the image cap.
  Do they take the new cap? — open
- [ ] 11. With no migration, an install's `attachment_bytes` rows go, and their images become rows with no file.
  Sync does not fetch them again, since the row exists.
  Is that acceptable, or does the sweep or a restore path need to treat a missing image file as missing? — open
- [ ] 12. A device on an older build refuses a fetched image over 5 MiB and drops the fetch.
  Does the change need a protocol version bump or a schema gate? — open
- [ ] 13. Flow: `local` (the default) or `remote`? — open

## Plan

To be written once the open questions that change the split are answered (`agents/IMPLEMENTATION-PLAN.md`).

## Outcome

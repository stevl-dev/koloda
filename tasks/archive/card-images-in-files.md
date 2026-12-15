# Images in files, and larger media caps

Status: done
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

- [x] 1. `docs/decisions/MEDIA-STORAGE.md` loses "keeping image bytes in the database keeps them atomic with card
  writes and inside one backup".
  How do its Ruling and Why read after the change?
  — The Ruling stores card media as files on desktop and the phone and keeps web images in its database.
  The Why drops the atomic-with-card-writes and one-backup argument.
- [x] 2. How does the sync server check size per route and mime (`media_max_bytes` in
  `crates/koloda-sync-proto/src/transport.rs`)?
  Is the image route held at 5 MiB and the media routes at the kind's cap?
  — The image `PUT` and `GET` stay at 5 MiB; the media routes take each kind under its own cap, images at 100 MiB.
  The image `GET` answers `not_found` for a stored image over 5 MiB, as for audio and video.
- [x] 3. The phone caps decodes at Android's bitmap limit since `6febf929`.
  Memory for several large images in one lesson is untested.
  What check, or what limit, does this task add?
  — No new limit; a device check of a lesson with several large images is listed for the human.
- [x] 4. Desktop: what does this task do about decoding a 100 MiB image in the renderer,
  and about the cards table's thumbnails?
  — Rely on Chromium's decoder; the cards table shows kind icons, not thumbnails, so it needs nothing.
  A desktop check with a 100 MiB image is listed for the human.
- [x] 5. Desktop shows an image by sending its bytes base64 over the host command and making a blob URL.
  Do images move to `koloda-media://<id>`, as audio and video are served, and the blob cache go?
  — Yes: desktop serves images over `koloda-media://<id>`, and its `get_attachment` bytes go.
  The blob cache stays for the web demo, which has no media URL.
- [x] 6. Desktop inserts an image by sending its bytes over `add_attachment`.
  Does a large image go through the path or the chunked paste of `media-ipc.ts`, as audio and video do?
  — Yes: a large image goes through the path or the chunked paste, as audio and video do.
  The size above which it does is question 14.
- [x] 7. The phone copies each image into a cache folder to give it a path.
  Does it return the media-folder path directly, as for audio and video, and the cache go?
  — Yes: the façade returns the stored file's path for every kind, and the image cache folder goes.
- [x] 8. The assistant's image cap is the card image cap today.
  Does it stay at 5 MiB, under its own constant? — Yes: it stays at 5 MiB.
  `ATTACHMENT_MAX_BYTES` keeps 5 MiB and names the cap of images held in a database (web cards, the assistant)
  and of the image route; the native card image cap is a new constant.
- [x] 9. `@koloda/srs` exports one `ATTACHMENT_MAX_BYTES` that the web demo and the native editors share.
  How does the editor learn its host's image cap: a per-host constant, or a value the host gives?
  — Per host, by the insert path: web reads images into memory under the 5 MiB `ATTACHMENT_MAX_BYTES`;
  desktop sends every file to main and checks the kind's native cap.
- [x] 10. Link embeds on desktop (`media-ipc.ts`) fetch an image up to the image cap.
  Do they take the new cap?
  — Yes: link embeds take the 100 MiB image cap.
- [x] 11. With no migration, an install's `attachment_bytes` rows go, and their images become rows with no file.
  Sync does not fetch them again, since the row exists.
  Is that acceptable, or does the sweep or a restore path need to treat a missing image file as missing?
  — Acceptable: existing images are lost, and nothing treats a missing image file specially.
- [x] 12. A device on an older build refuses a fetched image over 5 MiB and drops the fetch.
  Does the change need a protocol version bump or a schema gate?
  — No bump: pre-release, and an older device keeps a fetch of an image over 5 MiB waiting.
- [x] 13. Flow: `local` (the default) or `remote`?
  — `local`.
- [x] 14. Above what size does a desktop image go through the path or the chunked paste instead of `add_attachment`:
  every image, or only one over 5 MiB, the line the sync routes split on?
  — Every image, so desktop has one insert route.

## Plan

Not in the plan: the phone's card editor inserts no media, so it has no image cap to raise.

- [x] 1. Store every card image in the media folder on desktop and the phone
  Goal: in `crates/koloda`, every card attachment's bytes live in the media folder, as audio and video do.
  `add_attachment` stages every kind to a file before its transaction, and `add_attachment_file` copies an image
  without reading it whole; `AttachmentBytes::Inline` and `attachment_bytes::put`/`get` go, and `insert_attachment`
  takes staged bytes only.
  The sweep removes image files after commit as it does audio and video.
  `attachment_file_path` returns the file of any kind; `get_attachment_bytes` reads the image's file.
  Sync's `upload_source` reads an image's file for the one-body route, and `store_fetched` stages fetched image bytes.
  The `attachment_bytes` table stays in the migration series, since the web demo stores images in it;
  no migration moves desktop rows (question 11).
  Update `docs/decisions/MEDIA-STORAGE.md` (question 1), `crates/koloda/README.md`, the module docs of
  `repo/attachment_bytes.rs` and `repo/attachments.rs`, and `crates/koloda/src/repo/sync/README.md` where they
  say images live in the database.
  Constraints: `crates/koloda` and the docs named; no cap changes; no change to host commands or the web demo.
  Done when: `cargo test -p koloda` and `cargo test -p koloda-sync` pass, with a repo test that an added image is a
  file in the media folder, has no `attachment_bytes` row, and goes with the sweep.
  Commit: Store card images in the media folder on desktop and the phone
  Depends on: none

- [x] 2. Show the phone's card images from the media folder
  Goal: the mobile façade's `attachment_file` returns the stored file's path for every kind and takes no cache
  folder; `image_extension`, the copy into the cache, and `imageCacheDir` go.
  Regenerate the bindings (`nx run @koloda/mobile-native:bindings`) and drop the cache argument from
  `createMobileQueries` and its tests.
  Constraints: `apps/mobile`, `apps/mobile/src-rust`, `apps/mobile/native`.
  Done when: `nx run @koloda/mobile:test-rust` and `nx run @koloda/mobile:test` pass.
  Commit: Show the phone's card images from the media folder
  Depends on: 1

- [x] 3. Serve desktop card images over the media scheme
  Goal: on desktop, `useAttachmentImages` sets an image's `src` to `cardMediaUrlAtom`'s URL and its size from the
  attachment row, so no image bytes cross the host command.
  The blob cache stays for a host with no media URL (the web demo).
  `Queries.getAttachmentQuery` becomes optional, set only by web; the electron renderer drops it.
  The `get_attachment` host command, its `AttachmentContent` type, and `get_attachment_bytes` go;
  tests that read an image's bytes read its file instead.
  Regenerate the host types (`bun run gen:host-types`).
  Constraints: `libs/srs-react`, `libs/core-react`, `apps/electron-react`, `crates/koloda-host`, `crates/koloda`,
  `crates/koloda-sync` tests, `libs/native-host`.
  Done when: the `srs-react` tests cover an image shown by URL with its row's size, and an image shown from bytes
  when there is no media URL; `cargo test -p koloda -p koloda-sync -p koloda-host` and the touched lib tests pass.
  Commit: Serve desktop card images over the media scheme
  Depends on: 1

- [x] 4. Insert every desktop image through the media file route
  Goal: with `addMediaFileAtom` set, `addCardFile` sends every accepted file, images included, to main by path or
  by chunked paste, after checking its kind's cap; images no longer pass through the renderer whole.
  `Queries.addAttachmentMutation` becomes optional, set only by web; the electron renderer drops it.
  Update `docs/specs/MEDIA.md` and `docs/decisions/MEDIA-STORAGE.md` where they say the editor decodes an image:
  on desktop it does not, and an image that does not decode shows its alt text.
  Constraints: `libs/core-react`, `libs/srs-react`, `apps/electron-react`, and the docs named.
  Done when: `core-react` and `srs-react` tests cover an image going to `addMediaFile` when it is set and to the
  image add when it is not; the touched lib tests pass.
  Commit: Insert every desktop image through the media file route
  Depends on: 3

- [x] 5. Raise the card image and audio caps to 100 MiB
  Goal: native card images and audio are capped at 100 MiB in `crates/koloda` and `@koloda/srs`, with a new
  `validation.attachments.image-too-large` error for an image past it.
  `ATTACHMENT_MAX_BYTES` stays 5 MiB for web card images, assistant images, and the image route (question 8).
  `add_image_attachment` (the `add_attachment` host command) takes an image up to the native cap, and desktop
  main fetches a link embed up to it (question 10).
  The sync protocol's `MAX_AUDIO_BYTES` follows; the server takes audio up to 100 MiB on the media routes.
  Update `docs/specs/MEDIA.md` (§Formats and Size), `PROTOCOL.md` (§Media routes), the i18n catalogs, and the
  generated help corpus.
  Constraints: `crates/koloda`, `libs/srs`, `libs/app`, `apps/electron`, `crates/koloda-sync-proto`,
  `crates/koloda-server`, the docs named.
  Done when: the Rust and TS cap tests check each cap at the limit and one past it, the error parity test passes,
  and `bun run check:i18n` and `cargo test` for the touched crates pass.
  Commit: Raise the card image and audio caps to 100 MiB
  Depends on: 4

- [x] 6. Sync images over 5 MiB over the media routes
  Goal: an image over 5 MiB uploads and downloads in chunks over the media routes, under the image download
  policy; one up to 5 MiB keeps the image `PUT` and `GET`.
  The protocol's media routes take images up to 100 MiB, and the server's image `GET` answers `not_found` for a
  stored image over 5 MiB (question 2).
  `store_fetched_file` accepts an image.
  Update `PROTOCOL.md` (§Upload, §Download, §Media routes).
  Constraints: `crates/koloda-sync-proto`, `crates/koloda-server`, `crates/koloda-sync`, `crates/koloda` sync repo.
  Done when: a server test pins the image `GET` refusing an image over 5 MiB and the media start taking one, and an
  engine test syncs an image over 5 MiB between two devices; `bun run test:rust` passes.
  Commit: Sync images over 5 MiB over the media routes
  Depends on: 5

## Outcome

Every card image on desktop and the phone is a file in the media folder; the Rust repo writes nothing to
`attachment_bytes`, and the web demo still stores images there at 5 MiB.
The desktop serves images over `koloda-media://` and sends every card file to main by path; the `get_attachment`
command is gone and `add_attachment` is main-only, for link embeds.
The phone shows images from their stored file, with no cache copy.
Images and audio take up to 100 MiB, link embeds included; video stays at 500 MiB.
Sync sends images up to 5 MiB on the image route and larger ones in chunks on the media routes, under the image
download policy; the image `GET` answers `not_found` past 5 MiB.
No app, e2e suite, or device ran; the desktop and phone checks are a handoff in `tasks/DEFERRED.md`.

Spec: docs/specs/MEDIA.md
Review: none
Change rounds: 0

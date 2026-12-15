# SVG card images

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/MEDIA.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/MEDIA-STORAGE.md, agents/DECISIONS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-server/README.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md
Flow: local

## Intent

Accept SVG as a card image format on desktop and the phone, inserted by hand and, later, by Anki import.
Chemistry and diagram decks in Anki use SVG, and the `anki-import` backlog item keeps them.
`docs/specs/MEDIA.md` (§Formats and Size) rejects SVG today.

Scheduled from the backlog brief `tasks/backlog/card-svg-images.md`, read at `776f9482`; provenance only.

Decided in the brief:

- SVG is accepted for card media, inserted by hand as well as by import.
- It is not rasterized: it stays sharp, and the app keeps storing files unchanged.

Why the brief holds it safe:

- Desktop draws an SVG in `<img>` as a static image: no script runs and nothing remote loads.
- The phone draws it through `expo-image`, which renders SVG statically on Android with AndroidSVG.
- The risk is opening the file as a page, from a link or a devtools click: its scripts would run in the app's origin.
  The media protocol closes that by serving SVG with a Content-Security-Policy that blocks scripts.

Done when, on desktop and the phone:

- an SVG file can be inserted in the desktop card editor by paste, drop, pick, or embed from a link;
- it shows sharp in card preview, the card view, and lessons, and as the image icon in the cards table;
- it syncs to another device and shows there;
- opening the stored SVG as a page runs none of its scripts;
- assistant attachments still refuse SVG as an image.

What the code holds at `776f9482`:

- Format sniffing is twinned: `crates/koloda/src/domain/attachments.rs` (`sniff_image_mime`, `sniff_card_media_mime`)
  and `libs/srs/src/lib/attachments.ts` (`sniffImageMime`, `sniffCardMediaMime`, `ATTACHMENT_MIMES`,
  `CARD_MEDIA_MIMES`).
  `sniff_image_mime` also backs `validate`, the rule of images held in a database: the web host's card images and
  every assistant image.
  `sniff_conversation_attachment_mime` falls through to `text/plain`, so an SVG attached in the assistant is text today
  (`libs/srs/src/lib/attachments.test.ts`, "svg is text").
- Desktop and phone repos sniff the first 4096 bytes of a file (`HEAD_BYTES` in
  `crates/koloda/src/repo/attachment_bytes.rs`); `crates/koloda/src/repo/attachments.rs` and the sync fetch path
  (`validate_staged` in `crates/koloda/src/repo/sync/attachments.rs`) both sniff that head.
- The `Attachment` mime union for TS is a `ts(type = …)` string in the Rust domain, generated into
  `libs/native-host/src/generated/Attachment.ts`; `crates/koloda-host/src/wire.rs` has the conversation one.
- Sync: `ATTACHMENT_MIMES` in `crates/koloda-sync-proto/src/transport.rs` gates the one-body image route and, through
  `media_max_bytes`, the media routes; `crates/koloda-server/src/attachments.rs` checks it.
  `crates/koloda/tests/domain/attachments_tests.rs` asserts it equals the domain's image list.
  An older server refuses the mime with a `4xx`, and the upload waits with backoff (`PROTOCOL.md` §Upload).
  An older device's `validate_staged` finds no mime and finishes the fetch without storing the file.
- Desktop editor: `libs/core-react/src/lib/card-files.ts` preflights with `sniffCardMediaMime` and tells images by
  `ATTACHMENT_MIMES`; `libs/srs-react/src/lib/cards/card-content-text-area.tsx` builds the picker's accepted types
  from `CARD_MEDIA_MIMES` and `ATTACHMENT_MIMES`.
- The web editor decodes with `createImageBitmap` (`libs/core-react/src/lib/image-files.ts`), which rejects an SVG
  blob, and the web shows images through `blob:` URLs, which carry the app's origin and take no response header.
- Desktop serves media through `koloda-media://<id>` in `apps/electron/src/media-protocol.ts`, with no CSP header.
- The phone draws card images with `useImage` from `expo-image` 58.0.18 (`apps/mobile/src/cards/card-image.tsx`).
  Its Android `loadAsync` decodes through Glide `asDrawable`, where `expo-image` registers an AndroidSVG decoder.
  The decoder uses the viewBox, or the width and height when no viewBox is set.
  The view sizes itself from `image.width` and `image.height`.

## Scope

In:

- SVG recognized from its contents as a card image, in the Rust domain and its TS twin.
- Desktop and phone repos store it; sync carries it on the media routes alone; the server accepts it there.
- The desktop editor inserts it: paste, drop, pick, and embed from a link.
- The desktop media protocol serves it so that opening it as a page runs no script.
- `docs/specs/MEDIA.md`, `docs/decisions/MEDIA-STORAGE.md`, and `PROTOCOL.md` say so.

Out:

- Rasterizing, sanitizing, or rewriting SVG files.
- Compressed SVG (`.svgz`).
- Assistant attachments: SVG stays refused as an assistant image.
- Anki import itself (`anki-import`).
- Other new formats (`card-audio-formats`).

## Open questions

- [x] 1. Web demo: does the web app accept SVG? — no; it shows the format error.
  Its `blob:` URLs carry the app's origin and take no CSP header, so an SVG opened from one runs its scripts there.
  Its editor's `createImageBitmap` check also rejects SVG.
  `docs/decisions/APP-ROLES.md` lets the demo leave a feature out.
- [x] 2. Detection: what bytes count as SVG? — the root element is `svg` in the SVG namespace.
  Within the first 4096 bytes, after an optional UTF-8 BOM, whitespace, an XML declaration, comments,
  processing instructions, and a DOCTYPE, the first element is `<svg` with `xmlns="http://www.w3.org/2000/svg"`.
  A root without the SVG namespace draws nothing in `<img>`, so refusing it at insert beats a broken image.
- [x] 3. Size: what width and height the attachment row stores. — none, as for every image the desktop editor inserts.
  Each platform sizes it from the file.
  Still to check: what desktop and the phone show for an SVG with neither a viewBox nor a width and height.
- [x] 4. Phone fidelity: AndroidSVG lacks some filters, CSS inside SVG, and fonts that are not installed. — accepted.
  `MEDIA.md` says an SVG may draw differently on the phone.
- [x] 5. Response header on `koloda-media`. — `Content-Security-Policy: sandbox` on every response.
  No script runs and the page gets an opaque origin.
  An `<img>`, `<audio>`, or `<video>` ignores it, so no mime check is needed.
- [x] 6. Sync route: does SVG take the one-body image route? — no; it travels on the media routes alone.
  Found while implementing item 2: `PROTOCOL.md` decision 26 says an older app or server never meets a file it cannot
  take.
  On the image route an older app's fetch would get an SVG it cannot validate and drop it.
  On the media routes the image `GET` answers `not_found`, and the older app's fetch waits, as for an image over 5 MiB.

## Plan

- [x] 1. Serve card media under a sandbox CSP
  Goal: `createMediaHandler` in `apps/electron/src/media-protocol.ts` adds `Content-Security-Policy: sandbox` to
  every response it serves from a file, whole or ranged, GET or HEAD.
  A stored SVG opened as a page, from a link or a devtools click, then runs no script and has an opaque origin.
  An `<img>`, `<audio>`, or `<video>` ignores the header, so it applies to every mime.
  Add a `WHY:` comment on the header naming that risk.
  Constraints: `apps/electron/src/media-protocol.ts` and its test only.
  Done when: `apps/electron/src/media-protocol.test.ts` asserts the header on a whole and a ranged response;
  `apps/electron/src/media-protocol.test.ts` passes under the electron Vitest config.
  Commit: Serve card media under a sandbox CSP
  Depends on: none

- [x] 2. Recognize SVG as a card image in the Rust domain and sync
  Goal: in `crates/koloda/src/domain/attachments.rs`, add `MIME_SVG` (`image/svg+xml`) and an SVG sniff:
  within the first `MEDIA_SNIFF_BYTES` (4096, now also the repos' file head), after an optional UTF-8 BOM, whitespace,
  an XML declaration, comments, processing instructions, and a DOCTYPE, the first element is `<svg` followed by
  whitespace, `/`, or `>`, and its start tag sets `xmlns` to `http://www.w3.org/2000/svg` (either quote).
  Add `sniff_card_image_mime`, the raster sniff or SVG.
  `sniff_card_media_mime` and `validate_card_image` use it.
  `sniff_image_mime` and `validate` stay raster only: they are the rule of images held in a database, the web
  host's card images and every assistant image.
  `sniff_conversation_attachment_mime` keeps treating SVG as `text/plain`.
  Sync (open question 6): `ATTACHMENT_MIMES` in `crates/koloda-sync-proto/src/transport.rs` stays raster, so the image
  routes never carry an SVG.
  A new `MEDIA_ROUTE_IMAGE_MIMES` holds `image/svg+xml`, and `media_max_bytes` takes it at the image cap.
  The device uploads and downloads an SVG in chunks: `upload_source` in `crates/koloda/src/repo/sync/attachments.rs`
  and `goes_by_runs` in `crates/koloda-sync/src/attachments.rs` send by the image route only what it takes.
  `PROTOCOL.md` (§Upload, §Download, §Media routes, decision 26, the test list), `crates/koloda-sync/README.md`, and
  `docs/decisions/MEDIA-STORAGE.md` say so.
  Leave the `Attachment` `ts(type = …)` union alone; item 3 changes it with the TS twin.
  Constraints: `crates/koloda`, `crates/koloda-sync-proto`, `crates/koloda-sync`, `crates/koloda-server` tests, and the
  docs above.
  No TS.
  Done when: the shared cases in `crates/koloda/tests/cases/attachments.json` (`card-image-svg`) pass in
  `crates/koloda/tests/domain/attachments_tests.rs`; `validate` and `sniff_conversation_attachment_mime` refuse a real
  SVG as an image; the server's image routes refuse and hide an SVG the media routes stored; an engine test sends an
  SVG in chunks and fetches it on a second device under the image policy;
  `cargo test` and `cargo clippy --all-targets` pass for `koloda`, `koloda-sync-proto`, `koloda-server`, and
  `koloda-sync`.
  Commit: Recognize SVG as a card image in the Rust domain and sync
  Depends on: none

- [x] 3. Insert SVG card images on desktop
  Goal: mirror item 2 in `libs/srs/src/lib/attachments.ts`: the same SVG sniff, read against the shared
  `card-image-svg` cases, a card image list of the raster mimes plus `image/svg+xml`, and `sniffCardMediaMime`,
  `CARD_MEDIA_MIMES`, and `attachmentRowSchema` built on it.
  `ATTACHMENT_MIMES`, `sniffImageMime`, `addAttachmentSchema`, and the conversation schemas stay raster only.
  Add `image/svg+xml` to the `Attachment` `ts(type = …)` union in the Rust domain and regenerate
  `libs/native-host/src/generated/`.
  `libs/core-react/src/lib/card-files.ts` tells an image by the card image list.
  The desktop picker in `libs/srs-react/src/lib/cards/card-content-text-area.tsx` offers SVG through
  `CARD_MEDIA_MIMES`; the web picker keeps `ATTACHMENT_MIMES`.
  Check the link-embed path in `apps/electron/src/media-ipc.ts` takes an SVG link like any image.
  `docs/specs/MEDIA.md` (§Formats and Size): SVG is accepted in the desktop and mobile apps; in the web app it shows
  the format error.
  §Where Media Shows: an SVG may draw differently on the phone, which lacks some filters, CSS, and fonts.
  Constraints: `libs/srs`, `libs/core-react`, `libs/srs-react`, the generated host types, the Rust union string,
  `apps/electron` only if the embed path needs it, and `docs/specs/MEDIA.md`.
  The phone needs no code unless the size check below fails.
  Done when: `libs/srs` runs the shared `card-image-svg` cases; `card-files` tests send an SVG to the desktop's media path;
  `addAttachmentSchema`, the web's image rule, refuses it; `bun run check:push` passes.
  Manual, for the human: on desktop, paste, drop, pick, and embed an SVG; it shows in preview and a lesson, and the
  cards table shows the image icon; opening its `koloda-media://` URL in a window runs none of its script.
  On the phone, after sync, it shows in the card view and a lesson.
  On both, an SVG with neither a viewBox nor a width and height (open question 3).
  Commit: Insert SVG card images on desktop
  Depends on: 2

## Outcome

SVG is a card image on desktop and the phone.
The Rust domain and `@koloda/srs` tell it by its root element in the SVG namespace within the first 4096 bytes, read
against shared cases in `crates/koloda/tests/cases/attachments.json`.
The desktop editor inserts it by paste, drop, pick, and link embed; the web demo and assistant attachments refuse it.
Sync carries it on the media routes alone (question 6), so the image routes stay raster.
The desktop media protocol serves every file with `Content-Security-Policy: sandbox`.

Known limits, stated in `PROTOCOL.md` (§Media routes) and `MEDIA.md` (§Formats and Size):

- An SVG whose namespace is given through an entity, as some older Illustrator exports do, is refused.
- A server from before SVG refuses its upload, which drops until a later push of its card reports it missing.
- An app from before SVG waits on one of at most 5 MiB, and downloads and drops a larger one.

No app ran; the manual checks are a handoff in `tasks/DEFERRED.md`, including open question 3's size check.

Spec: docs/specs/MEDIA.md
Review: blocking 1 (crates/koloda-sync-proto/PROTOCOL.md §Media routes: what an app from before SVG does with one)
Change rounds: 0

# SVG card images

Status: draft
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
- Desktop and phone repos store it; sync carries it on the image and media routes; the server accepts it.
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

- [ ] 1. Web demo: does the web app accept SVG? — open
  Recommended: no; it shows the format error.
  Its `blob:` URLs carry the app's origin and take no CSP header, so an SVG opened from one runs its scripts there.
  Its editor's `createImageBitmap` check also rejects SVG.
  `docs/decisions/APP-ROLES.md` lets the demo leave a feature out.
- [ ] 2. Detection: what bytes count as SVG? — open
  Recommended: within the first 4096 bytes, after an optional UTF-8 BOM, whitespace, an XML declaration, comments,
  processing instructions, and a DOCTYPE, the first element is `<svg` with `xmlns="http://www.w3.org/2000/svg"`.
  A root without the SVG namespace draws nothing in `<img>`, so refusing it at insert beats a broken image.
- [ ] 3. Size: what width and height the attachment row stores. — open
  Recommended: none, as for every image the desktop editor inserts; each platform sizes it from the file.
  Still to check: what desktop and the phone show for an SVG with neither a viewBox nor a width and height.
- [ ] 4. Phone fidelity: AndroidSVG lacks some filters, CSS inside SVG, and fonts that are not installed. — open
  Recommended: accept it, and say in `MEDIA.md` that an SVG may draw differently on the phone.
- [ ] 5. Response header on `koloda-media`. — open
  Recommended: `Content-Security-Policy: sandbox` on SVG responses: no script runs and the page gets an opaque origin.
  An `<img>` ignores it.

## Plan

## Outcome

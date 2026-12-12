# SVG images

`docs/specs/MEDIA.md` rejects SVG images.
Chemistry and diagram decks in Anki use them, and import keeps them (`tasks/backlog/anki-import.md`).

## Decided

- SVG becomes an accepted image format for card media, inserted by hand as well as by import.
- It is not rasterized: it stays sharp, and the app keeps storing files unchanged.

## Why it is safe

- Desktop and the web draw an SVG in `<img>` as a static image: no script runs and nothing remote loads.
- The phone draws it through `expo-image`, which renders SVG statically on Android (AndroidSVG).
- The risk is opening the file as a page, from a link or a devtools click: its scripts would then run in the app's
  origin.
  The media protocol serves SVG with `Content-Security-Policy: script-src 'none'` (or `sandbox`) to close that.

## Open questions

- Detection: SVG is XML text, so recognizing it from its contents is weaker than a binary header.
  `docs/specs/MEDIA.md` says the format comes from the contents, never the name.
- The sync image routes accept `image/svg+xml` (`crates/koloda-sync-proto/src/transport.rs`, `ATTACHMENT_MIMES`).
- AndroidSVG supports less than browsers (some filters, CSS inside SVG, fonts that are not installed).
  An SVG may look different on the phone.
- An SVG has no fixed pixel size; what width and height the attachment row stores.

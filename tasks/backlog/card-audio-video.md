# Card audio and video

Cards can hold images only.
`docs/specs/MEDIA.md` (§Scope) says audio and video are not supported.
This item adds both: insert a file into a markdown field, store it, sync it, and play it in preview and lessons.

## What already fits

- `attachments.mime` is free text, and `width` and `height` are nullable.
  An audio row needs no SQL migration.
- Card content stays a plain markdown string with `attachment:<id>` references
  (`docs/decisions/MEDIA-STORAGE.md`).
  The renderer can choose an image, an audio player, or a video player from the stored mime.
- `docs/decisions/MEDIA-STORAGE.md` (§Why) already expects large media to move to another byte store by size,
  without a content migration.

## What has to change

- Format checks by magic bytes, on both hosts:
  `libs/srs/src/lib/attachments.ts` and `crates/koloda/src/domain/attachments.rs`.
- The sync protocol's accepted mimes and size cap: `ATTACHMENT_MIMES` and `MAX_ATTACHMENT_BYTES` (5 MiB)
  in `crates/koloda-sync-proto/src/transport.rs`, which must equal the device's cap.
  Server quotas follow from that.
- Insertion in the editor (`libs/srs-react/src/lib/cards/image-insertion.ts`) accepts the new formats.
- Playback in lesson and preview rendering (`libs/srs-react/src/lib/lessons/lesson-card-field-markdown.tsx`),
  and in the phone's card view (`apps/mobile/src/cards/card-markdown.tsx`), which needs a native player.
- Where a reference shows without playing: the cards table icon, assistant messages, the card editor.
- `docs/specs/MEDIA.md`, and `docs/specs/SYNC.md` for when large files download on the phone.

## Open questions

- Audio only first, or both together?
  Audio fits the current caps; video does not.
- Video size.
  A sync request body is at most 16 MiB and a page 8 MiB.
  Large video needs chunked transfer, a file-backed byte store, or a low cap.
- Formats.
  For example MP3, M4A/AAC, Ogg/Opus, WAV for audio; MP4/H.264 and WebM for video.
  Each must play in Electron's Chromium and on Android.
- Markdown syntax for a reference.
  Reuse `![alt](attachment:<id>)` and render by mime, or a distinct form.
- Playback in lessons.
  Autoplay on show or reveal, a replay hotkey, and whether the front's audio replays on reveal.
- Recording your own voice, as Anki does, is a separate item.

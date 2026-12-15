# More card audio formats

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/MEDIA.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-server/README.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md
Flow: local

## Intent

Accept FLAC, raw AAC, and audio-only WebM as card audio, on desktop and the phone.
Card audio accepts MP3, M4A, Ogg, and WAV today (`docs/specs/MEDIA.md` §Formats and Size).
Anki decks also carry FLAC, raw AAC, and audio-only WebM from browser recorders.
The `anki-import` backlog item keeps these files instead of dropping them.

Scheduled from the backlog brief `tasks/backlog/card-audio-formats.md`, read at `dd495cf4`; provenance only.

Decided in the brief:

- Accept FLAC, AAC in ADTS (`.aac`), and audio-only WebM as audio formats.
- An audio-only WebM is stored as `audio/webm`, so it gets an audio player.
  Detection looks for a video track; without one, a WebM is audio.
  Anki uses `[sound:…]` for audio and video alike, so the extension says nothing.
- No transcoding, and no bundled ffmpeg.
  Formats neither platform plays (AMR/3GP, AVI, WMV, FLV, most MKV) stay rejected.
  Import drops them and reports them.

Done when, on desktop and the phone:

- a FLAC, an ADTS AAC, and an audio-only WebM file can be inserted in the desktop card editor by paste, drop, or pick;
- each shows the audio player in card preview and lessons on desktop, and plays;
- each syncs to the phone and shows the phone's audio player there, and plays where the phone can decode it;
- a WebM with a video track is still inserted as video;
- a file in none of the accepted formats still shows the format error.

What the code holds at `dd495cf4`:

- Format sniffing is twinned.
  Rust: `sniff_card_media_mime` and `sniff_audio_mime` in `crates/koloda/src/domain/attachments.rs`,
  with `MIME_*` constants and the private `AUDIO_MIMES`.
  TS: `sniffAudioMime`, `sniffVideoMime`, and `AUDIO_ATTACHMENT_MIMES` in `libs/srs/src/lib/attachments.ts`,
  which builds `CARD_MEDIA_MIMES` and `getAttachmentKind`.
- WebM is recognized by its EBML header with DocType `webm` (`is_webm` / `isWebm`), and is always `video/webm`.
  Nothing reads its tracks yet.
- Desktop and phone repos sniff only the first `MEDIA_SNIFF_BYTES` (4096) of a file
  (`crates/koloda/src/repo/attachment_bytes.rs`).
  A file sniffed whole and one sniffed by its head must agree.
- `isMp3` / its Rust twin take any file that starts with an `ID3` tag for MP3.
  The MPEG frame check already refuses ADTS (layer bits `00`).
- The TS `Attachment` mime union is a `ts(type = …)` string on the Rust `Attachment`,
  generated into `libs/native-host/src/generated/Attachment.ts`.
- Sync: `AUDIO_MIMES` in `crates/koloda-sync-proto/src/transport.rs` gates the media routes through
  `media_max_bytes`; `crates/koloda/tests/domain/attachments_tests.rs` asserts the domain's list.
  `PROTOCOL.md` §Media routes lists the accepted mimes and, for SVG, what an older app and server do with a new one.
- The desktop picker's accepted types come from `CARD_MEDIA_MIMES`
  (`libs/srs-react/src/lib/cards/card-content-text-area.tsx`).
  Desktop serves media with its stored mime through `koloda-media://` (`apps/electron/src/media-protocol.ts`).
- The phone picks its player by attachment kind: `expo-audio` for audio, `expo-video` for video
  (`apps/mobile/src/cards/card-media.tsx`).
  `docs/specs/MEDIA.md` (§Where Media Shows) says a file the phone cannot play shows its alt text.
- The mobile app targets Android and iOS (`apps/mobile/README.md`).

## Scope

In:

- New audio mimes in the Rust and TS domains, the generated `Attachment` union, and the sync protocol's lists.
- Sniffing FLAC, ADTS AAC, and audio-only WebM, with tests in both twins.
- `docs/specs/MEDIA.md` (§Formats and Size) and `PROTOCOL.md` (§Media routes), including what an older app and
  an older server do with the new mimes.
- Desktop insert and playback, and phone playback, of the new formats.

Out:

- Anki import itself (`anki-import` backlog item).
- Transcoding, and any format neither platform plays.
- Audio in the web app, which stays desktop and phone only.
- Re-sniffing or migrating attachments already stored.

## Open questions

- [ ] 1. Do the installed Electron and an Android device play each of FLAC, ADTS AAC, and audio-only WebM
  (Opus and Vorbis)? — open; the brief asks to confirm before accepting.
- [ ] 2. iOS: AVFoundation, under `expo-audio`, plays FLAC and ADTS AAC but not WebM (nor the Ogg accepted today).
  Is the spec's alt-text fallback enough there, or does iOS need more? — open; the brief names only Android.
- [ ] 3. Mime names: `audio/flac`, `audio/aac`, and `audio/webm`? — open.
- [ ] 4. A WebM whose `Tracks` element lies past the 4096-byte head cannot be checked for a video track.
  Does it stay `video/webm`, as today, so the head and the whole file agree? — open.
- [ ] 5. An audio-only WebM stored before this task stays `video/webm`, and its bytes keep their id.
  Is leaving it as video acceptable? — open.
- [ ] 6. A FLAC or an AAC file can start with an ID3 tag, which sniffs as MP3 today.
  Should the sniffer skip an ID3 tag and look at what follows? — open.
- [ ] 7. The sync media routes' mime list (`AUDIO_MIMES` in `crates/koloda-sync-proto/src/transport.rs`) and its
  mirrors take the new mimes; what do an app and a server from before this task do with them? — open;
  the brief raised the list, and `PROTOCOL.md` §Media routes states this for SVG.

## Plan

## Outcome

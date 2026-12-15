# More card audio formats

Status: done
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

- [x] 1. Do the installed Electron and an Android device play each of FLAC, ADTS AAC, and audio-only WebM
  (Opus and Vorbis)? — Accepted on the installed code, without a device run.
  Electron 44.5.1's `libffmpeg.so` carries the FLAC, raw ADTS AAC, and Matroska/WebM demuxers,
  and the AAC, FLAC, Opus, and Vorbis decoders.
  On Android, `expo-audio` plays through Media3 1.9.1 ExoPlayer, whose default extractors take FLAC, ADTS, and
  Matroska, decoded by the platform's codecs.
  A file a platform cannot play shows its alt text (`docs/specs/MEDIA.md` §Where Media Shows), so a gap degrades.
  The device run is left as a handoff in `tasks/DEFERRED.md` at Archive.
- [x] 2. iOS: AVFoundation, under `expo-audio`, plays FLAC and ADTS AAC but not WebM (nor the Ogg accepted today).
  Is the spec's alt-text fallback enough there, or does iOS need more? — The fallback is enough.
  A file the phone cannot play shows its alt text; no iOS-only work.
- [x] 3. Mime names: `audio/flac`, `audio/aac`, and `audio/webm`? — Yes.
- [x] 4. A WebM whose `Tracks` element lies past the 4096-byte head cannot be checked for a video track.
  Does it stay `video/webm`, as today, so the head and the whole file agree? — Yes.
  A WebM is `audio/webm` only when its head holds the whole `Tracks` element, and every track in it is audio.
- [x] 5. An audio-only WebM stored before this task stays `video/webm`, and its bytes keep their id.
  Is leaving it as video acceptable? — Yes; no migration and no re-sniffing.
- [x] 6. A FLAC or an AAC file can start with an ID3 tag, which sniffs as MP3 today.
  Should the sniffer skip an ID3 tag and look at what follows? — Yes, within the 4096-byte head.
  A tag that runs past the head, such as one with cover art, still sniffs as MP3, as today.
- [x] 7. The sync media routes' mime list (`AUDIO_MIMES` in `crates/koloda-sync-proto/src/transport.rs`) and its
  mirrors take the new mimes; what do an app and a server from before this task do with them? —
  `PROTOCOL.md` §Media routes states it, as it does for SVG.
  At `dd495cf4`: an older server refuses the upload with `bad_request`.
  An older device's `attachment_kind` takes an unknown mime for an image, so it downloads the file by runs under the
  image policy.
  Its `validate_staged` then finds FLAC and AAC unknown and drops them, and stores an audio-only WebM as `video/webm`.
  Each device stores the mime it sniffs, so the two devices may differ for one id.

## Plan

- [x] 1. Recognize FLAC, AAC, and audio-only WebM in the Rust domain and sync
  Goal: in `crates/koloda/src/domain/attachments.rs`, add `MIME_FLAC` (`audio/flac`), `MIME_AAC` (`audio/aac`), and
  `MIME_WEBM_AUDIO` (`audio/webm`), appended to `AUDIO_MIMES` in that order.
  `sniff_audio_mime` reads only the first `MEDIA_SNIFF_BYTES`, so the head and the whole file agree:
  - FLAC starts with `fLaC`.
  - ADTS AAC starts with a 7-byte ADTS header: the 12-bit sync `0xFFF`, layer `00`, a sampling-frequency index of 0
    to 12, and a frame length no shorter than the header (9 bytes with a CRC).
    The MP3 frame check keeps refusing it.
  - One or more ID3v2 tags at the start are skipped by their syncsafe size, plus 10 bytes when the footer flag is set.
    `fLaC` or an ADTS header right after them is FLAC or AAC.
    Anything else after them, or a tag that runs past the head, is MP3, as today.
  - A WebM (`is_webm`) is `audio/webm` when its `Segment` holds a whole `Tracks` element within the head,
    with at least one `TrackEntry`, and every `TrackEntry` has `TrackType` 2 (audio).
    Walk the `Segment`'s children, sized or unknown, and stop at the first `Cluster`.
    Any other WebM falls through to `sniff_video_mime` and stays `video/webm`.
  Add a `WHY:` comment for the head-only track check and for the ID3 skip.
  Add a rule table `card-media-audio` to `crates/koloda/tests/cases/attachments.json`, its inputs as hex
  (`repeat` pads long runs), each `expect` either `{ "accepted": true, "stored": "<mime>" }` or the format code.
  Cases: FLAC; ADTS with and without CRC; ADTS with a bad sampling index (refused); an MP3 frame (still MP3);
  ID3 then `fLaC`; ID3 then ADTS; ID3 then an MP3 frame; ID3 with a footer; an ID3 tag past the head (MP3);
  WebM with one audio track; WebM with a video track; WebM with both; WebM with no `Tracks` before a `Cluster`;
  WebM whose `Tracks` ends past the head; Matroska `mkv` with an audio track (refused).
  `crates/koloda/tests/domain/attachments_tests.rs` reads the table; update its list assertions.
  Sync: append the same three mimes to `AUDIO_MIMES` in `crates/koloda-sync-proto/src/transport.rs`.
  Add an `audio/flac` upload to the server's media route tests (`crates/koloda-server/tests/server/media_tests.rs`).
  `PROTOCOL.md` §Media routes lists the new mimes and states what an older app and server do with them,
  as open question 7 records.
  Leave the `Attachment` `ts(type = …)` union alone; item 2 changes it with the TS twin.
  Constraints: `crates/koloda`, `crates/koloda-sync-proto`, `crates/koloda-server` tests, and `PROTOCOL.md`.
  No TS.
  Done when: the `card-media-audio` cases pass in `crates/koloda/tests/domain/attachments_tests.rs`;
  the server stores an `audio/flac` upload;
  `cargo test` and `cargo clippy --all-targets` pass for `koloda`, `koloda-sync-proto`, `koloda-server`, and
  `koloda-sync`.
  Commit: Recognize FLAC, AAC, and audio-only WebM in the Rust domain and sync
  Depends on: none

- [x] 2. Insert FLAC, AAC, and audio-only WebM on desktop
  Goal: mirror item 1 in `libs/srs/src/lib/attachments.ts`: the three mimes in `AUDIO_ATTACHMENT_MIMES`, in the
  same order, and the same sniffing in `sniffAudioMime`, read against the shared `card-media-audio` cases in
  `libs/srs/src/lib/attachments.test.ts`.
  Add the three mimes to the `Attachment` `ts(type = …)` union in the Rust domain and regenerate
  `libs/native-host/src/generated/`.
  Check the desktop picker (`libs/srs-react/src/lib/cards/card-content-text-area.tsx`) offers `.flac`, `.aac`, and
  `.weba`/`.webm` files through `CARD_MEDIA_MIMES`; add extensions to its accepted types only if it does not.
  Check `libs/core-react/src/lib/card-files.ts` sends them to the media path.
  The phone needs no code: it picks the audio player by `getAttachmentKind`.
  `docs/specs/MEDIA.md` (§Formats and Size) lists FLAC, AAC, and WebM under audio, and says a WebM with a video track
  is a video.
  Add the three formats to the audio check in `apps/mobile/README.md`.
  Constraints: `libs/srs`, `libs/core-react` and `libs/srs-react` only if the checks need it, the generated host types,
  the Rust union string, `docs/specs/MEDIA.md`, and `apps/mobile/README.md`.
  Done when: `libs/srs` runs the shared `card-media-audio` cases; `card-files` tests send a FLAC to the media path;
  `bun run check:push` passes.
  Manual, for the human: on desktop, paste, drop, and pick a FLAC, an AAC, and an audio-only WebM; each shows the audio
  player in preview and a lesson, and plays; a WebM with video still shows the video player.
  On the phone, after sync, each shows the play button and plays (left as a handoff, open question 1).
  Commit: Insert FLAC, AAC, and audio-only WebM on desktop
  Depends on: 1

## Outcome

FLAC (`audio/flac`), ADTS AAC (`audio/aac`), and audio-only WebM (`audio/webm`) are card audio on desktop and the phone.
The Rust domain and `@koloda/srs` tell them within the first 4096 bytes, read against the shared `card-media-audio`
cases in `crates/koloda/tests/cases/attachments.json`.
An ID3 tag at the start is skipped within the head, so a tagged FLAC or AAC is no longer taken for MP3.
A WebM is audio when its head holds its whole `Tracks` element and every track is audio; any other WebM stays a video.
This is stricter than the approved plan's "an audio track and no video track"; the plan text was updated to match.
The sync media routes take the three mimes, and `PROTOCOL.md` (§Media routes) states what older apps and servers do.

Not done as planned: no `card-files` test sends a FLAC to the media path.
That path does not depend on the format and is already tested with Ogg, so the test would re-check sniffing alone
(`agents/TESTING.md` §One home per behavior).

No app ran.
Playback rests on the installed code (question 1); the desktop and phone checks are handoffs in `tasks/DEFERRED.md`.

Spec: docs/specs/MEDIA.md
Review: blocking 1 (FUNCTIONAL-SPECIFICATIONS §Concept sections: a spec line about files stored before WebM audio)
Change rounds: 0

# More audio formats

Card audio accepts MP3, M4A, Ogg, and WAV (`docs/specs/MEDIA.md`).
Anki decks also carry FLAC, raw AAC, and audio-only WebM from browser recorders.
Import keeps them instead of dropping them (`tasks/backlog/anki-import.md`).

## Decided

- Accept FLAC, AAC in ADTS (`.aac`), and audio-only WebM as audio formats.
- An audio-only WebM is stored as `audio/webm`, so it gets an audio player.
  Detection looks for a video track; without one, a WebM is audio.
  Anki uses `[sound:…]` for audio and video alike, so the extension says nothing.
- No transcoding, and no bundled ffmpeg.
  Formats neither platform plays (AMR/3GP, AVI, WMV, FLV, most MKV) stay rejected; import drops them and reports them.

## Open questions

- Confirm playback on both platforms before accepting: the installed Electron (with its proprietary codecs)
  and an Android device, for each of FLAC, AAC, and audio-only WebM.
- The sync media routes' mime list (`AUDIO_MIMES` in `crates/koloda-sync-proto/src/transport.rs`) and the TS mirror.

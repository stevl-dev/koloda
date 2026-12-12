# Images in files, and larger media caps

Card images are capped at 5 MiB and stored in SQLite (`docs/decisions/MEDIA-STORAGE.md`).
Anki has no per-kind cap; its only limit is 100 MiB per media file for sync
(`MAX_INDIVIDUAL_MEDIA_FILE_SIZE` in Anki's `rslib/src/sync/media/mod.rs`).
Import should bring every image Anki can sync, at full size (`tasks/backlog/anki-import.md`).

## Decided

- On desktop and the phone, every image moves to the media folder, as audio and video are stored today.
  A 100 MiB row is read whole and holds the database lock, which is why audio and video left SQLite.
  The Rust `attachment_bytes` table and its code are deleted.
- No migration (`agents/BACKWARDS-COMPATIBILITY.md`).
- Images and audio are capped at 100 MiB; video stays at 500 MiB.
- An image up to 5 MiB keeps the single-request image route.
  A larger one uses the chunked media routes, which already carry images; their caps become per route.
- The web demo keeps images in its SQLite store at 5 MiB: it has no media folder and does not sync.
- The editor on desktop and the phone accepts images up to the new cap.
- Import does not downscale images.

## Open questions

- `docs/decisions/MEDIA-STORAGE.md` loses "keeping image bytes in the database keeps them atomic with card writes and
  inside one backup"; the ruling and its Why change.
- The sync server's checks per route and mime (`media_max_bytes` in `crates/koloda-sync-proto/src/transport.rs`).
- Showing a very large image on the phone: decodes are capped at Android's bitmap limit since `6febf929`,
  but memory for several large images in one lesson is untested.
- Desktop: decoding a 100 MiB image in the renderer, and the cards table's thumbnails.

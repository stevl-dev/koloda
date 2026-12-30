# Import Anki decks and collections

Koloda cannot import from Anki.
Without it, an Anki user cannot switch without losing their decks and history, and shared decks are out of reach.
This brief records the decisions made for `.apkg` and `.colpkg` import, and the facts checked in Anki's source.
Import ships last, once the features it maps onto exist.

## Prerequisites

Import does not start until these exist; each is its own backlog entry with a brief.

- `card-variants`, then `cloze-cards`: one entry makes several cards.
- `nested-decks`: Anki decks keep their place in the tree.
- `deck-description`: the Anki deck's description has its own field.
- `card-suspend`: suspended Anki cards stay suspended.
- `card-tags`: Anki tags, flags, and "marked".
- `card-set-due-date`: its review row with no rating receives Anki's "Set due date" entries.
- `card-math`: MathJax content.
- `card-svg-images`, `card-images-in-files`, `card-audio-formats`: media kept instead of dropped.
- `mobile-inline-tags`: furigana, subscript, and superscript on the phone.

## Where it runs

- In Rust (`crates/koloda`), behind a host command, on desktop and the phone.
  The web demo has no import.
- A reader written for Koloda.
  Anki is AGPL-3.0 and Koloda is MIT: no dependency on Anki's code, and no vendored `.proto` files.
  The few protobuf messages needed are written by hand as `prost` structs; field numbers are facts of the format.
- New dependencies `zip`, `zstd`, `prost`, through `agents/DEPENDENCIES.md`.

## Package format (checked in Anki's `main`)

From `rslib/src/import_export/package/` and `proto/anki/import_export.proto`:

| Version | Collection file | Compression | Media list | Schema |
| --- | --- | --- | --- | --- |
| Legacy1 | `collection.anki2` | none | JSON `{"0": "cat.jpg"}` | V11 |
| Legacy2 | `collection.anki21` | none | JSON | V11 |
| Latest | `collection.anki21b` | zstd: collection, media list, each media file | protobuf `MediaEntries` | V18 |

- `meta` is a protobuf `PackageMetadata { version = 1 }` (unknown 0, legacy1 1, legacy2 2, latest 3), not compressed.
  Without it: Legacy2 if `collection.anki21` exists, else Legacy1.
  An unknown version is refused as made by a newer Anki.
- `MediaEntries { repeated MediaEntry entries = 1 }`, `MediaEntry { name = 1, size = 2, sha1 = 3 }`;
  size and sha1 describe the uncompressed file.
- Media files sit in the zip as `0`, `1`, `2`…, by their position in the media list.
  A missing `media` entry means no media (old AnkiDroid).
- A Latest `.colpkg` also holds a dummy `collection.anki2` saying "update Anki"; readers ignore it.
- `.apkg` and `.colpkg` share the container; a `.colpkg` holds a whole collection.

Decided: read all three versions, in both package kinds.
Many shared decks on AnkiWeb are legacy, and both legacy versions are schema V11, so one reader covers them.

## Collection schema (checked in Anki's `main`)

From `rslib/src/storage/` and `proto/anki/{notetypes,decks}.proto`:

- Anki opens V11 to V18 and refuses 12 and 13.
  Opening an older file upgrades it in place, so the importer reads its own temporary copy.
- V18 tables: `notetypes(id, name, mtime_secs, usn, config)`, `fields(ntid, ord, name, config)`,
  `templates(ntid, ord, name, mtime_secs, usn, config)`, `decks(id, name, mtime_secs, usn, common, kind)`,
  `deck_config(id, name, mtime_secs, usn, config)`, `config(KEY, usn, mtime_secs, val)`.
  Each `config`, `common`, and `kind` is a protobuf blob.
- `Notetype.Config`: `kind = 1` (normal 0, cloze 1), `sort_field_idx = 2`, `css = 3`, `original_id = 10`.
- `Notetype.Template.Config`: `q_format = 1`, `a_format = 2`.
- `Notetype.Field.Config`: `rtl = 2`, `font_name = 3`, `font_size = 4`, `description = 5`, `plain_text = 6`.
- `decks.kind` is a `Deck.KindContainer` (`normal = 1`, `filtered = 2`), not `Deck` (where they are 6 and 7).
  `Deck.Normal`: `config_id = 1`, `description = 4`, `markdown_description = 5`, `desired_retention = 10`.
- Name columns use a custom `unicase` collation; the reader registers a stand-in or queries on them fail.
- `notes(id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data)`,
  `cards(id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data)`,
  `revlog(id, cid, usn, ease, ivl, lastIvl, factor, time, type)`: the same in V11 and V18.
- `notes.flds` splits on `\x1f`; `notes.tags` on spaces.
- `cards.data` is JSON: `s` and `d` (FSRS memory), `dr`, `decay`, `lrt` (last review time).
- `cards.due` above 365,000 is a learning card's due time in seconds; otherwise a day number counted from `col.crt`.
- A card in a filtered deck has the filtered deck in `did`, and its home deck and due in `odid` and `odue`.
  Filtered decks are not imported, so the importer puts such a card back in `odid`.

Not yet checked: the JSON keys of V11's `col.models`, `col.decks`, and `col.dconf`; the `cards.type` and `queue`
values; the `deck_config` proto; where V18 keeps `crt` and the day rollover.
Anki's Rust serializers and upgrade helpers hold them.

## Note types and templates

- One Koloda template per Anki note type, always new.
  If the title is taken, a suffix such as "Basic (2)".
- Fields keep their order and become markdown fields, none required: Anki allows an empty first field.
  Font, size, and right-to-left settings are dropped.
- One layout per Anki card template, read from its front and back:

| In the Anki template | In the layout |
| --- | --- |
| `{{Field}}` on the front | display, in order |
| `{{Field}}` only on the back | reveal, in order |
| `{{FrontSide}}` | nothing; display fields stay visible |
| `{{type:Field}}` | a type field |
| `{{cloze:Field}}` | a cloze layout |
| `{{hint:Field}}` | reveal |
| `{{text:…}}`, `{{furigana:…}}`, `{{kana:…}}`, `{{kanji:…}}` | the field; furigana becomes `ruby` |
| `{{#F}}…{{/F}}`, `{{^F}}…{{/F}}` | the condition dropped, its fields kept; empty fields are skipped already |
| `{{tts …}}`, `{{Tags}}`, `{{Deck}}`, `{{Card}}`, labels, HTML around fields, CSS | dropped |

- A field no template shows stays in the content; the editor and the table show it.
- Import creates exactly the cards Anki has (task `card-variants`).

## Content

- HTML converts to markdown: `br` and `div` to line breaks and paragraphs, tables to GFM tables,
  `img` and `[sound:…]` to attachment references, MathJax to the math syntax `card-math` chooses.
- `ruby`, `rt`, `rp`, `sub`, `sup`, and `u` stay as inline HTML (`tasks/backlog/mobile-inline-tags.md`).
- Styling (colors, sizes, alignment) is dropped and counted.
- Furigana in bracket form (`漢字[かんじ]`) becomes `ruby` only in fields a template shows through
  `furigana:`, `kana:`, or `kanji:`; elsewhere brackets are text.
- The original HTML is not kept.
  The package is the source: a later import of the same file with a better converter updates entries not edited since.

## Decks, tags, presets

- One Koloda deck per Anki deck, under its parent, always new; a suffix if the path is taken.
  The source id is kept, so a re-import finds the deck.
- A deck's own template (used to add cards by hand) is the note type used most in it.
- The Anki deck's description goes to `deck-description`'s field, as markdown, cut to its 16,384-character limit.
- Tags come over as tags; flags and "marked" become tags (`flag:red`, `marked`).
- Deck options are not imported yet: every deck of one import shares one new preset.
- Source ids are kept on entries (Anki note GUID), templates (note type id), and decks (deck id).

## Scheduling

- Due dates are recomputed, not copied.
  Each card's history is replayed through Koloda's FSRS-7 (`replay_card_memories`), and the due date set
  as reschedule-on-apply sets it: from the last review, and due at once when that is past.
- The new preset's weights: optimized on the imported history when it is large enough for the optimizer,
  defaults otherwise.
  Anki's FSRS-6 weights are not used; FSRS-6 presets are rejected (below).
- Review history is always imported when the package has it; there is no option.
  A user who does not want someone else's history resets the imported cards afterwards.
- A card with a schedule but no usable history gets its memory from Anki: `cards.data` `s` and `d` when present,
  else stability estimated from the interval.
  It becomes new only when Anki holds nothing to estimate from; the summary counts those.

Revlog rules, from Anki's `rslib/src/revlog/mod.rs` and `rslib/src/scheduler/fsrs/params.rs`:

- Kinds: Learning 0, Review 1, Relearning 2, Filtered 3, Manual 4, Rescheduled 5.
  `ease` is the button; 0 means none was pressed.
- A filtered-deck review with rescheduling on logs as Learning, Review, or Relearning: nothing marks it.
- Filtered with `factor` not 0 is an early review, in any deck: kept.
- Filtered with `factor` 0 is cramming or preview: dropped.
- Keep entries with a button above 0 that are not cramming; Anki's FSRS keeps the same set.
- Manual with `factor` 0 and `ivl` 0 is a Forget: the history starts after it.
  Old Anki and some reset paths write no entry; like Anki, the history then starts at the card's last
  group of learning steps.
  Reimplement this; do not copy it.
- Manual with `factor` not 0 is a Set due date: it becomes `card-set-due-date`'s review row with no rating.
- Rescheduled (FSRS reschedule on change): dropped; import recomputes anyway.
- Not yet checked: how Learning and Relearning are assigned to learn states.

## Media

- Images: PNG, JPEG, GIF, WebP, AVIF, and SVG as they are, up to 100 MiB.
- BMP, TIFF, and ICO convert to PNG without loss (the `image` crate); none becomes a format users can insert.
- HEIC is dropped and reported.
- Audio and video: the accepted formats as they are; FLAC, AAC, and audio-only WebM once `card-audio-formats` lands.
  AMR/3GP, AVI, WMV, FLV, and unplayable MKV are dropped and reported.
- Over a kind's cap: dropped and reported.
- Template media (fonts and images used only from CSS, usually named `_…`) and files no note uses: skipped silently.
- A reference to a file the package lacks becomes `[missing: cat.jpg]`, tagged and reported.

## Size

For scale: 50k cards, 1M reviews, 5 GB of media.

- One local transaction behind a blocking progress screen; cancel rolls it back.
  Media files are staged before their rows, so the existing sweep cleans up after a rollback.
- Free disk checked first, from the package's sizes; on the phone, including the copy into app cache.
- The collection is decompressed to a temporary file; media is streamed one entry at a time and hashed as written.
- Sync capture packs cohorts by envelopes and bytes, not cards: under 5,000 envelopes and 16 MiB each
  (`crates/koloda-sync-proto/PROTOCOL.md`).
  Presets, templates, and decks first; then each entry with its cards and reviews, so no review arrives before its card.
- The server's per-space quota and disk watermarks hold growing writes; that is expected.
- Progress by stage: reading, media, cards, reviews, optimizing, writing.

## Flow

1. Pick a file: an Import button and drag and drop on desktop; a menu item on the phone, and "open with" for
   `.apkg` and `.colpkg`.
2. Analyze, writing nothing: decks, notes, cards, reviews, media size; what converts and what drops;
   in a sync space, how much it adds.
3. Import.
4. Summary with final counts, and a reminder to keep the package file.

- No options.
  A note whose GUID was already imported is skipped and counted.
- Per-entry problems become tags, such as `import::missing-media` and `import::dropped-audio`.
- No undo action: deleting the imported decks removes them.

## Later

- Re-import that updates entries matched by GUID, skipping entries edited since import.
- Deck options: Anki presets as Koloda presets (retention, maximum interval, steps; the deck's own retention).
- Image occlusion.
- Converting unsupported audio and video with the user's own ffmpeg on desktop, if reports show they are common.
- CSV and TSV import, including Anki's text export headers (`#separator`, `#html`, `#deck`, `#notetype`,
  `#tags`, `#guid`).

## Rejected

- An HTML field type with template CSS: Anki's look comes mostly from template CSS, which stays out either way,
  and the phone would need a WebView renderer.
- FSRS-6 presets to keep Anki's weights: two algorithms kept forever, while optimizing on the same history
  gives FSRS-7 weights fitted to the same data.
- A flat import before variants: it makes data that cannot become entries later.
- Bundling ffmpeg: tens of MB on every install for rare files.

## To check before building

- The schema items marked not yet checked above.
- How often unsupported media formats occur, on one or two large shared decks.

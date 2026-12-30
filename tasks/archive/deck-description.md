# Deck description

Status: done
Guides: agents/DB.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/ASSISTANT-MAP.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda/src/repo/sync/README.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, apps/mobile/README.md
Flow: local

## Intent

A deck has a description, written by the deck's author for the people who study it (credits, sources, study
instructions), apart from the user's own notes.
Anki import needs the field to fill (`tasks/backlog/anki-import.md`).

Done when the user can read and edit a deck's description on the deck's Details tab on desktop, web, and phone,
it syncs between devices, and the assistant can read it.

Triaged from the backlog brief `tasks/backlog/deck-description.md`, read at `8a347340`.

## Scope

In:

- An optional markdown description on decks: trimmed, empty is not kept, at most 16,384 UTF-16 units (counted as
  notes are), the same rule in TypeScript and Rust.
- A schema migration, both repo stacks, the host command types.
- An editable field on Details, desktop and phone, saved and discarded with the other deck values.
  It edits the markdown source.
- Sync: the description reaches other devices and merges apart from notes and the title.
- Assistant: reads it, marked as the deck author's text, as background and not instructions.
  A preview in `list_decks`, whole in the single-deck read. No tool writes it.
- Specs: DECKS.md, ASSISTANT-DATA-ACCESS.md, and SYNC.md if it lists what syncs by field.

Out:

- Rendering the markdown anywhere: deck page, lesson start, deck list.
- A description in the add-deck form.
- Anki import and its HTML-to-markdown conversion.
- Descriptions on templates or presets.

## Decisions

- A separate field from notes, holding markdown.
- Shown on the Details tab only.
- The assistant reads it. It may be a stranger's text once imported, so the prompt must not present it as the user's.
- Limit 16,384; import truncates what is longer.

## Sync approach

A sync protocol change. The human approved the proposal below; ask again if the wire change differs from it.

The approved change, following `PROTOCOL.md` (§Schema versions):

- `decks` goes from schema 2 to 3, with a new update group `description` (`description`, `updated_at`).
- `decks` / `create` is unchanged. A deck that has a description sends it as a same-commit `description` update, as
  `decks.parent` does. The human chose this over carrying it in the create, which was first approved.
- A space created at an older schema holds description writes until the operator raises `decks`, as `decks.parent`
  did at schema 2.

## Progress

Complete, reviewed twice, and landed at the human's ask.

- A second review found no product bug. It moved two misplaced trap comments and added tests that fail when a move,
  a phone save, a web edit, a sync, or a heal loses or swaps the description.
  The other fixes: shared cases for the length limit, the assistant's tool guidance in the spec, and random histories
  that raise schemas one version at a time.
  300 histories of each test pass (seeds 1 to 300).
- Once, `@koloda/native-host:test` failed inside `check:changed` with no output kept; it passed on its own, in two
  later full runs, and in 8 repeats.
  Still unexplained, so it is in `tasks/DEFERRED.md`.
- The app checks are in `tasks/CHECKS.md`.

## Open questions

None.

## Outcome

A deck has an optional markdown description from its author, apart from the user's notes.

- It is edited on the deck's Details on desktop, web, and phone, and saved with the other deck values.
  It is trimmed, a blank one is cleared, and the limit is 16,384 UTF-16 units on both hosts.
- It syncs in its own group, `decks.description`, at `decks` schema 3, so it merges apart from the title and notes.
  A device holds description writes until the operator raises the space's `decks` to 3
  (rollout: server, devices, then `write-schema`).
- The assistant reads it as the author's background, never as instructions, and no tool writes it.
- The random sync histories raise schemas one version at a time, as the server does.

Checks: `bun run check:changed` passed on the code as it lands, and so did 300 histories of each random test.
Nobody has run the apps with it; the checks are in `tasks/CHECKS.md`.
The check there of a space newer than the app now uses `decks` schema 4, since the app knows 3.
One unexplained failure of `@koloda/native-host:test` is in `tasks/DEFERRED.md`.

Spec: docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/DECKS.md
Review: blocking 2 (CODE-DOCUMENTATION: two misplaced trap comments; TESTING: no test before landing saw a lost description), nit 4 (TS-RUST-DOMAIN-MIRRORING §Rule cases, a missing line in the assistant spec, schema raises that skip a version, formatting); all fixed
Change rounds: 1

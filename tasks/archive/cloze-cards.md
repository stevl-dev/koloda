# Cloze cards: one card per cloze number

Status: done
Guides: agents/TASKS.md, docs/specs/ENTRIES.md, docs/specs/TEMPLATES.md, docs/specs/CARDS.md, docs/specs/LESSON-SESSION.md, docs/decisions/FIXED-CARD-PARENTS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/DB.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, apps/mobile/README.md, agents/I18N.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md
Flow: local

## Intent

Hide parts of a text, as in `{{c1::Paris}} is the capital of {{c2::France}}`, and study one card per cloze number.
Cloze is the most common note type in large shared Anki decks, and `anki-import` waits on it.

Scheduled from the backlog brief `tasks/backlog/cloze-cards.md`, read at `44855ede`; provenance only.

Done when, on desktop, web, and the phone:

- an entry on a cloze layout makes one card for each cloze number in its cloze field;
- the front hides that number's deletions, showing the hint if there is one, and the back reveals them;
- each card is scheduled and reviewed on its own;
- editing the text adds the card of a new number;
- the cards sync between devices.

## Scope

In: cloze layouts, cloze parsing in TypeScript and Rust, the cards they make, rendering in lessons, preview, and card
views, the editors, sync, and the specs.

Out:

- Image occlusion: it needs a mask editor of its own.
- Anki import (`anki-import`).
- Type-in cloze (question 5).
- A seeded cloze template (question 6).

## Context

- Card variants are done (`tasks/archive/card-variants.md`).
  A card is an entry and a layout, fixed at creation; an edit creates missing cards and never deletes one.
- A cloze card also needs its number.
  That changes the `cards` table and the `cards`/`create` payload, and every "has a card of this layout" check
  (`create_cards`, `missing_template_cards`, and their TypeScript twins).
- `card_layouts` (`crates/koloda/src/domain/entries.rs`) makes a card when a display field is not blank.
  A cloze layout needs its own rule.
- Lessons already take one new card of an entry per day (`LESSONS.md` §New Cards of an Entry).
- `tasks/DEFERRED.md` (`## crates/koloda`) has two entries that cloze touches: two devices can each create the same
  card of an entry, and an entry synced in late misses a new layout's card.
  Cloze makes the first likelier, since any text edit can add a number.
- Anki's syntax (manual, and PR ankitects/anki#4333):
  - `{{c1::text}}`, `{{c1::text::hint}}`;
  - `{{c1,2::text}}`: one deletion on several cards, the new form;
  - nesting, the inner deletion wholly inside the outer;
  - type-in as `{{type:cloze:Text}}` in the card template, several answers separated by commas.
- Anki keeps the card of a removed number until the user runs Empty Cards.

## Open questions

- [x] 1. Syntax. — Anki's, including hints, `c1,2`, and nesting, so import keeps text as it is.
- [x] 2. The card of a removed number. — Kept with its history, as an edit does for a layout today.
  It shows the text with nothing hidden.
- [x] 3. How a layout is cloze. — A fourth layout item operation, `cloze`, at most one per layout.
  The other items behave as now, so an "Extra" field is a reveal item.
- [x] 4. Markdown. — A deletion may hold inline formatting, list items, or a table cell's content.
  Check against the renderer before promising one that crosses a block or cell boundary.
- [x] 5. Type-in cloze. — Left out; it becomes its own backlog item, added when this task lands.
- [x] 6. A default cloze template. — None seeded; the user sets the operation in the template editor.
- [x] 7. Duplicate cards from two devices (Context). — Settled with the sync payload change, so a card's identity is
  decided once: a new card's id is derived (Design).

## Design

Agreed before the schema and protocol change.

- `cards.cloze_number` (migration V31), 0 for a card of a layout that is not cloze.
- `cards`/`create` gains `cloze_number`, and `templates` structure the `cloze` operation, both in place at schema 1
  (`PROTOCOL.md` ruling 27).
  The migration empties the sync tables; every device syncs before upgrading, since Replace drops unsynced data.
- A new card's id is derived from its entry id, layout id, and cloze number (UUIDv8 from SHA-256), in Rust only.
  Two devices that make the same card then make one card.
  Ruling 20 (UUIDv7) changes for cards, and an entry's cards order by layout position and cloze number, not id.
  The devices may keep different `created_at` for such a card.
- While a template is in use, a layout cannot become or stop being cloze.
- A cloze layout makes one card per number in its cloze field; its other items do not decide that.

## Progress

- [x] Parser: `libs/srs/src/lib/cloze.ts`, `crates/koloda/src/domain/cloze.rs`, `tests/cases/cloze.json`.
- [x] Templates: the `cloze` operation, its validation and lock, in both languages.
- [x] Cards: migration, both stores, derived ids, sync.
- [x] Rendering: lessons, preview, card views; desktop, web, phone.
- [x] Editors and specs.
- [x] Self-review: the assistant and the no-cards message did not know cloze layouts; fixed.
  300 random sync histories passed (seeds from 1).
- [x] Review of `00f53a43f`: five blocking findings, fixed, and a clock-dependent test made stable.
- [x] The review's nits: stale text corrected, and the limits of a markdown deletion in LESSON-SESSION.md
  (§Field Operations).
  A second card beside one whose id is not derived is back in `tasks/DEFERRED.md`: a card made before V31, or
  reminted by Add.
- [x] At landing: `tasks/CHECKS.md`, `apps/mobile/DEVICE-CHECKS.md`, and the type-in cloze backlog item (question 5).

## Outcome

A layout can be a cloze layout, and an entry on it makes one card for each cloze number in the cloze field, on desktop,
web, and the phone.

- The syntax is Anki's, with hints, several numbers on one deletion, and nesting; numbers run from 1 to 500.
- The front hides the card's own deletions behind "[...]" or the hint, and the back shows them; both are highlighted.
- An edit makes the card of a new number and keeps the card of a removed one, with its progress.
- The native store derives a new card's id from its entry, layout, and cloze number, so two devices that make the same
  card make one.
- A lesson takes new cards of one age by their entry, oldest first, in both stores, since derived ids have no order.
- The assistant proposes cloze cards, and drops the ones that Add would refuse.

Every device has to sync before it installs this version.
Migration V31 empties the sync tables, so the devices need a new space, and joining one with Replace drops what was not
synced (`PROTOCOL.md` ruling 27).

Checks: `bun run check:changed` passed on the code as it lands.
The 300 random sync histories ran before the review's fixes, which do not touch sync.
Nobody has run the apps with it; the checks are in `tasks/CHECKS.md` and `apps/mobile/DEVICE-CHECKS.md`.

Left for later, in `tasks/DEFERRED.md`: the second card beside one whose id is not derived, the missing card of a new
layout, and a deletion around a whole block.
Type-in cloze is `cloze-type-in` in `tasks/BACKLOG.md`.

Spec: docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/CARDS.md, docs/specs/ENTRIES.md, docs/specs/LESSON-SESSION.md, docs/specs/LESSONS.md, docs/specs/TEMPLATES.md
Review: blocking 5 (LESSON-SESSION, new cards of one age in random order; ENTRIES §Cloze Deletions, a number out of range not shown as written; ASSISTANT-CARD-GENERATION, a tool description without cloze and numbers that Add refuses; emphasis lost around a deletion inside a word), all fixed; nit 4 (a deferred entry removed too early, a deletion around a whole block, the landing list, stale text), the first two deferred, the rest fixed; out of scope 1 (the size of `target/`)
Change rounds: 2

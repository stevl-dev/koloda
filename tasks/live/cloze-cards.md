# Cloze cards: one card per cloze number

Status: draft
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
  decided once.
  The rule itself is not designed yet; agree it before changing the protocol.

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
- [ ] Nits the review left open:
  - A card made before V31, or given a new id by Add (`mint` in `crates/koloda/src/repo/sync/join.rs`), has no derived
    id, so a device that edits its entry before the card arrives makes a second one.
    Nothing repairs a space that already holds two.
    The entry this branch removed from `tasks/DEFERRED.md` still holds for both.
  - The `tasks/DEFERRED.md` entry on the missing card of a new layout waits for a rule that derived ids now give.
  - A deletion around a whole code block or table row renders garbled, and LESSON-SESSION.md (§Field Operations) does
    not say so.
  - Stale text: card ids in `agents/DB.md` and `PROTOCOL.md` (§Primary keys), `cards.cloze_number` missing from
    `FIXED-CARD-PARENTS.md` (§Applies when), the layout comment in `apps/mobile/src/components/deck-cards.tsx`,
    and question 7 above.
- [ ] At landing: `tasks/CHECKS.md`, `apps/mobile/DEVICE-CHECKS.md`, and the type-in cloze backlog item (question 5).
  The review's fixes add two checks: bold around a deletion inside a word (`ich **{{c1::geh}}**e`) on desktop, web, and
  the phone, and the lesson order of the cards that a new layout makes.

## Outcome

Spec: none — not started
Review: not run
Change rounds: 1

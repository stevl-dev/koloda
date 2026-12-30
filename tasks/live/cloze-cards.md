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

Each has a proposed answer, not yet agreed.

- [ ] 1. Syntax. — open.
  Proposed: Anki's, including hints, `c1,2`, and nesting, so import keeps text as it is.
- [ ] 2. The card of a removed number. — open.
  Proposed: keep it with its history, as an edit does for a layout today; it shows the text with nothing hidden.
  Deleting it would lose study progress on a typo.
- [ ] 3. How a layout is cloze. — open.
  Proposed: a fourth layout item operation, `cloze`, at most one per layout.
  The other items behave as now, so an "Extra" field is a reveal item.
- [ ] 4. Markdown. — open.
  Proposed: a deletion may hold inline formatting, list items, or a table cell's content.
  One that crosses a block or cell boundary is to be checked against the renderer before it is promised.
- [ ] 5. Type-in cloze. — open.
  Proposed: leave it out, and add it later as its own backlog item.
- [ ] 6. A default cloze template. — open.
  Proposed: none seeded; the user sets the operation in the template editor.
- [ ] 7. Duplicate cards from two devices (Context). — open.
  Proposed: decide with the sync payload change, so the card's identity is settled once.

## Outcome

Spec: none — not started
Review: not run
Change rounds: 0

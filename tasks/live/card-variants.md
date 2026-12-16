# Card variants: several cards from one note

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/CARDS.md, docs/specs/TEMPLATES.md, docs/specs/LESSONS.md, docs/specs/ASSISTANT-CARD-GENERATION.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/FIXED-CARD-PARENTS.md, agents/DECISIONS.md, agents/BACKWARDS-COMPATIBILITY.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/CACHE-REFRESH.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md
Flow: local

## Intent

Let one note make several cards, one per template layout, starting with reverse cards.
Today a card is one content record and one studied item.
Anki splits the two: a note holds the content, and each of its note type's card templates makes a card.
Reverse cards, "type the answer both ways", and cloze all need one record to make several scheduled items.
Without that, most real Anki decks cannot be imported faithfully (backlog item `anki-import`).

Scheduled from the backlog brief `tasks/backlog/card-variants.md`, read at `258ca202`; provenance only.

Shape, from the brief:

- A note holds the content: one value per template field.
- A template holds its fields and 1..N layouts.
  Each layout is today's list of display, reveal, and type fields.
- A card is a pair of a note and a layout, with its own scheduling.
  Reviews stay on cards.
- Editing a note's content changes every card made from it.
- Reverse cards come first: a template with two layouts.

Decided in the brief:

- A note may have cards for only some of its template's layouts, and each card is stored explicitly.
  - Anki makes a card only when its front shows something.
    "Basic (optional reversed card)" makes card 2 only when its "Add Reverse" field is filled.
  - Import creates exactly the cards Anki has.
  - A note added in Koloda gets no card for a layout whose display fields are all empty.
- Notes carry a nullable source id: the Anki note GUID.
  - Import matches notes by it, so importing a deck twice does not duplicate it.
  - A card's Anki identity is its note's source id plus the layout's position.
- No data migration: the project is pre-release (`agents/BACKWARDS-COMPATIBILITY.md`).

Other backlog items wait on this one:

- `card-tags` puts tags on notes, so a note's cards share them; the human chose to land notes first.
- `cloze-cards` adds cloze as a variant kind, one card per cloze number.
- `anki-import` maps Anki notes onto notes and cards.

Done when, on desktop, web, and the phone:

- a template can have two layouts, and a note on it makes a front-to-back and a back-to-front card;
- each card is scheduled and reviewed on its own;
- editing the note changes what both cards show;
- a note whose second layout shows nothing makes only the first card;
- notes and their cards sync between devices.

## Scope

In: notes as an entity; template layouts (1..N); cards as note and layout pairs; reverse cards;
the editor, the cards table, lessons, sync, and the phone on the new model; the specs and decisions that change.
Out: cloze (`cloze-cards`); tags (`card-tags`); Anki import itself (`anki-import`); data migration.

## Open questions

- [ ] 1. `docs/decisions/FIXED-CARD-PARENTS.md`: a card's note and layout are fixed at creation,
  and a note's deck and template are fixed as a card's are today.
  The ruling needs extending to notes, and deleting a note deletes its cards. — open
- [ ] 2. Sync: notes become an entity with their own field groups, and card content leaves the card.
  The cascade from deck and template deletes now reaches notes, then cards. — open
- [ ] 3. Adding or removing a layout on a template in use: create or delete the matching cards,
  or lock the layouts as fields are locked today. — open
- [ ] 4. Burying sibling cards (Anki hides a note's other cards until the next day): wanted now, or with suspend. — open
- [ ] 5. The cards table: one row per card or per note. — open
- [ ] 6. The assistant's card generation and reading, which work on cards today. — open
- [ ] 7. Statistics that count cards: unchanged, since cards stay the studied unit. — open, confirm

## Plan

Shaped after the open questions are answered (`agents/IMPLEMENTATION-PLAN.md`).

## Outcome


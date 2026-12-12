# Card variants: several cards from one note

Today a card is one content record and one studied item.
Anki splits the two: a note holds the content, and each of its note type's card templates makes a card.
Reverse cards, "type the answer both ways", and cloze all need one record to make several scheduled items.
Without that, most real Anki decks cannot be imported faithfully (`tasks/backlog/anki-import.md`).

## Shape

- A note holds the content: one value per template field.
- A template holds its fields and 1..N layouts; each layout is today's list of display, reveal, and type fields.
- A card is a pair of a note and a layout, with its own scheduling.
  Reviews stay on cards.
- Editing a note's content changes every card made from it.
- Reverse cards come first: a template with two layouts.
  Cloze is a separate entry (`tasks/backlog/cloze-cards.md`).

## Decided

- A note may have cards for only some of its template's layouts, and each card is stored explicitly.
  Anki makes a card only when its front shows something: "Basic (optional reversed card)" makes card 2 only
  when its "Add Reverse" field is filled.
  Import creates exactly the cards Anki has.
  A note added in Koloda gets no card for a layout whose display fields are all empty.
- Notes carry a nullable source id: the Anki note GUID.
  Import matches notes by it, so importing a deck twice does not duplicate it.
  A card's Anki identity is its note's source id plus the layout's position.
- No data migration: the project is pre-release (`agents/BACKWARDS-COMPATIBILITY.md`).

## Open questions

- `docs/decisions/FIXED-CARD-PARENTS.md`: a card's note and layout are fixed at creation, and a note's deck and template
  are fixed as a card's are today.
  The ruling needs extending to notes, and deleting a note deletes its cards.
- Sync: notes become an entity with their own field groups; card content leaves the card.
  The cascade from deck and template deletes now reaches notes, then cards.
- Adding or removing a layout on a template in use: create or delete the matching cards, or lock the layouts as fields
  are locked today.
- Burying sibling cards (Anki hides a note's other cards until the next day): wanted now, or with suspend.
- The cards table: one row per card or per note.
- The assistant's card generation and reading, which work on cards today.
- Statistics that count cards: unchanged, since cards stay the studied unit.

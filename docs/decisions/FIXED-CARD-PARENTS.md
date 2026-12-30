# Fixed card parents

## Ruling

- An entry's deck and template are set when the entry is created and never change.
- A card's entry, layout, and cloze number are set when the card is created and never change.
  A card stores no template; it takes its entry's.
- `cards.deck_id` is a copy of its entry's deck, written only when the card is created, so deck-scoped reads
  filter cards without a join.
- `entries.deck_id`, `entries.template_id`, `cards.entry_id`, `cards.layout_id`,
  `cards.cloze_number`, and `cards.deck_id` are written only by creation.
  No update path in either store, and no sync update group, writes them.
- Deleting an entry deletes its cards and their reviews.
- A feature that moves an entry to another deck, changes an entry's template, or moves a card to another entry or
  layout must first replace this ruling.
  The replacement names how deleting a deck or template then reaches the entry and its cards:
  cascade by the parents at creation (an entry moved out still dies with its first deck),
  per-entry tombstones on deck delete, or the server reporting dead entries to devices.

## Why

Sync cascades a deck delete to entries, cards, and reviews, and a template delete to entries and their cards,
by the parents recorded when each row was created (`crates/koloda-sync-proto/PROTOCOL.md` §Deletes).
That keeps a 50k-card deck delete to one envelope.
If an entry could change deck, or a card its entry, devices would disagree about which rows a delete covers.
The product already says a card cannot be moved (`docs/specs/CARDS.md`); this ruling is what depends on it.

Two devices that edit one entry offline may each create the same card.
The native store derives a new card's id from its entry, layout, and cloze number, so both creates name one card and
the space keeps the first.
There is no unique index on those columns: a create that failed on apply could not be repaired by the device that
wrote it.

## Applies when

- A change lets an entry move between decks or change its template, or a card move between entries or layouts, in a
  spec, either store, or the UI.
- A change adds a write to `entries.deck_id`, `entries.template_id`, `cards.entry_id`, `cards.layout_id`,
  `cards.cloze_number`, or `cards.deck_id` outside creation.
- Not needed for entry content, card scheduling, or reset changes that leave those columns alone.

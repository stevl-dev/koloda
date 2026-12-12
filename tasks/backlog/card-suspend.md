# Suspend cards

A user can only delete or reset a card they want out of their reviews today.
Anki suspends it: the card keeps its content and history, and leaves lessons until it is unsuspended.
Import brings suspended Anki cards in as suspended (`tasks/backlog/anki-import.md`).

## Shape

- Suspend and unsuspend one card, or a selection in the table and the phone's list.
- A suspended card is left out of lessons, lesson counts, and the due forecast.
- The table shows it and can filter by it.
- Its scheduling stays as it was; unsuspending makes it due by its stored due date.

## Decided

- Bury is left out.
  Anki's bury only lasts until the next day, and import drops it.

## Open questions

- Statistics: are suspended cards counted in card totals and maturity.
- Leech handling (`tasks/backlog/leech-detection.md`) can suspend automatically once this exists.
- The sync field group for the flag.

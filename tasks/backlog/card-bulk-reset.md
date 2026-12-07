# Bulk reset with confirmation

`docs/specs/CARDS.md` (§Resetting Progress) has reset on one graded card, with no confirmation.
It wipes the scheduling and deletes the card's review history, so a misclick loses data for good.
Bulk delete already exists in the table view and on the phone (`docs/specs/CARDS.md` §Table View).

## Shape

- Reset asks first, for one card and for a selection, as delete does.
- The selection's reset follows bulk delete: it covers only the selected cards that match the search and filters.
- Cards that were never graded are skipped; the confirmation says how many cards it resets.
- No data or sync change: each card writes `cards.reset` and blank `cards.scheduling`, as a single reset does now.

## Open questions

- A confirmation dialog, or an undo toast instead (the old TODO note offered either).
  Undo is harder: the deleted reviews would need restoring, and the reset may already be pushed.
- Whether a large selection resets in one transaction, and how the sync outbox handles thousands of resets at once.

# Set due date

The user cannot change a card's scheduling by hand today.
`docs/specs/CARDS.md` says the only way is resetting progress.
Anki's "set due date" takes a day count or a range, such as `0`, `7`, or `3-10`, and spreads the cards across it.

## Shape

- One card from its details view, or a selection from the table and the phone's list.
- The input is days from today, or a range that spreads cards randomly across those days.
- No schema change.
  It writes `cards.due_at` and `scheduled_days` through the existing `cards.scheduling` sync group,
  as applying optimized weights already does without a review.

## Open questions

- New cards: leave them out, or turn them into review cards.
  A new card has no stability or difficulty, so FSRS would need starting values.
- Does it write a review row, as Anki writes a manual entry in its log?
  Reviews feed the optimizer and statistics, so a manual row needs a way to be left out of both.
  Without one, the card's history does not explain its due date.
- Applying optimized weights recomputes memory from reviews.
  It must keep a manually set due date, or say that it does not.
- What "keep the interval" means, as Anki's `!` suffix does: also set `scheduled_days`, or only the due date.

## For Anki import

Anki import needs this first (`tasks/backlog/anki-import.md`).
Anki logs a set due date as a Manual revlog entry with no button pressed, a nonzero `factor`, and the new interval.
Import turns each one into the review row with no rating that this feature defines, so whatever shape the row takes
here, it must carry a due date set by hand at a past time.

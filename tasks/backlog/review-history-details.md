# Review history details

A card's review history shows a timestamp and a grade per review (`docs/specs/CARDS.md` §Review History).
That does not explain why a card is due when it is.

## Shape

Each entry also shows:

- the interval the grade set: from the review to the next due time
- the time the review took

A review row holds the card's scheduling before the grade.
The values after a grade are the next review's, or the card's current values for the last review.
The time is stored on each review.
No data change and no new read: the history already loads these rows.

## Open questions

- Whether stability, difficulty, and retrievability at the time of each review show too, or stay hidden.
  They answer "why" for a power user, and add a wall of numbers for everyone else.
- Whether the assistant reads the same history, to explain a card's schedule when asked.
- The phone's card view shows the same history, so it changes too.
- Reviews from before optimized weights were applied show the interval they set then, not a recomputed one.

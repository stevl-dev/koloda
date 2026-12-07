# Review forgotten today

A card graded "Again" goes through relearning and then may be due days later.
Once relearning ends, nothing brings it back the same day.
Anki's Custom Study offers "review forgotten cards" for the last N days.

## Shape

- An option to take the cards that have a review rated "Again" since the day boundary.
- No data change: the cards come from `reviews.rating` and `reviews.reviewed_at`.

## Open questions

- Grade or practice only.
  A second same-day grade changes FSRS memory, so practice only is the likely default.
  Koloda's preview does not grade, but it covers one card (`docs/specs/CARDS.md` §Card Preview), not a lesson.
- Today only, or the last N days as in Anki.
- Where it starts, and whether it shares that entry point with `lesson-review-ahead`.
- How these cards count against today's progress.

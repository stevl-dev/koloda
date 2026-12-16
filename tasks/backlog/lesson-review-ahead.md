# Review ahead

A lesson takes only cards that are due (`docs/specs/LESSON-SESSION.md` §Init).
Learn-ahead does not cover this: it re-appends a card graded in the open session when its new due time falls
before the cutoff (§Learn Ahead).
Anki's Custom Study offers "review ahead" by a number of days.

## Shape

- An option to take review cards due within the next N days, soonest due first, after the due cards.
- No data change: cards are picked by `cards.due_at`.
- FSRS already handles an early grade: retrievability is higher, so stability grows less.

## Open questions

- Where it starts: the lesson dialog, next to the amounts, or its own entry on the lessons overview.
- Grade or practice only.
  Anki lets the session leave scheduling alone.
  Koloda's preview does not grade, but it covers one card (`docs/specs/CARDS.md` §Card Preview), not a lesson.
- Whether learning cards count, or only review cards.
- How these cards count against daily limits and today's progress.

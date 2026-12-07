# Reschedule on apply

Applying optimized weights recomputes each card's stability and difficulty from its reviews
(`docs/specs/ALGORITHMS.md` §Optimization).
Due times, intervals, and the other scheduling numbers stay until each card's next grade.
A card due in six months keeps the due time the old weights set, even when the new ones would bring it in sooner.
Anki offers "reschedule cards on change" when FSRS parameters change.

## Shape

- An option at apply time: keep due dates (today's behavior) or reschedule them.
- Rescheduling sets each card's due time from its recomputed memory and the preset's desired retention,
  counted from its last review, with the preset's maximum interval and fuzz.
- Only cards in review state; learning and relearning cards keep their steps.
- No schema change: it writes `cards.scheduling`, which apply already writes.

## The hard part

`docs/decisions/FSRS-OPTIMIZER.md` keeps scheduling in TypeScript.
Rust writes only card memory, in the same commit as the weights.
Rescheduling computes intervals, so either:

- Rust computes them too, and a test pins them to what ts-fsrs would give, as the memory replay is pinned; or
- TypeScript reschedules after the apply, in a second write, so devices can see new memory beside old due dates.

Either way the decision changes.

## Open questions

- Whether changing desired retention by hand offers the same reschedule, as Anki does.
- A card whose new due time is already past becomes due at once.
  A large apply can flood today's reviews; spread them, or warn with a count first.
- Whether the reschedule is shown in a card's history, since no review explains its new due time.
- Thousands of scheduling writes in one apply, and the sync outbox.

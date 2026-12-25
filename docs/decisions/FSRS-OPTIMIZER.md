# FSRS Optimizer

## Ruling

- Fitting FSRS weights to review history runs in Rust, in `koloda` on the native hosts (desktop and the phone),
  through the `fsrs` crate.
- Scheduling stays in TypeScript (`@koloda/srs` over ts-fsrs), as `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` says.
  The optimizer never grades cards and never rewrites review rows.
- The only handoff between the two is an algorithm's weights string.
  It holds exactly `FSRS7_WEIGHT_COUNT` numbers, for FSRS-7, the model ts-fsrs schedules with.
- Rust writes card memory when weights or a deck's algorithm change:
  applying optimized weights, a native save that changes an algorithm's weights (`update_algorithm`),
  a native save that points a deck at another algorithm (`update_deck`),
  and a native delete that moves an algorithm's decks to its successor (`delete_algorithm`).
  In that transaction, it replays each card's reviews through the crate and stores stability, fast stability,
  and difficulty.
  The replay must equal what grading the same history with ts-fsrs stores.
  A test pair pins it on both sides from one file of cases (`crates/koloda/tests/cases/fsrs-scheduler.json`).
- A reschedule is the one place Rust sets due times (`crates/koloda/src/domain/reschedule.rs`).
  It sets a review card's due time and scheduled days from its memory, counted from its last review.
  The interval, its fuzz, and the maximum interval must equal what ts-fsrs gives for the same memory,
  as `createFSRSScheduler` configures it.
  It is never less than a day, the least a grade that leaves a card in review gives.
  A test pair pins it on both sides from the same file.
- The crate is pinned to an exact version, because a bump can change the fitted weights or the model it trains.
  It trains FSRS-7, and a bump must keep training the model the scheduler uses.
- ts-fsrs is pinned to an exact version too, because a bump can change the day count, the clipping below,
  or the memory a grade stores.
  `fsrs-scheduler.json` pins each of them for both sides.
- Time between reviews is counted the way ts-fsrs counts it for FSRS-7: fixed 24-hour days, with fractions.
  It runs from each review's time in the scheduler, not from when the row was written.
  It is not counted by UTC calendar dates or by the learning day (`dayStartsAt`).
- `@koloda/srs` clips weights to the ts-fsrs FSRS-7 bounds each time it builds a scheduler.
  The crate clips to the same bounds when it scores or replays with them.
  So the scores describe the weights the scheduler grades with, even for weights entered outside the bounds.
- Moving to another FSRS model is one change across the crate pin, ts-fsrs, the weight count on both sides,
  and the stored algorithms.
- The optimizer has no TypeScript twin.
  The web demo offers no optimization (`docs/decisions/APP-ROLES.md`).

## Why

The reviews live in the SQLite database Rust owns on each native host, and the `fsrs` crate is the reference optimizer.
Running it there keeps review history off IPC and out of the phone's JS.
The fitted weights only predict well if training sees days the way the scheduler does,
so the two must change together.
The scores the user compares only describe the scheduler if they use the weights it will grade with, after clipping.
The recompute runs in Rust for the same reason: it reads every review of the algorithm's cards,
and it lands in the same transaction as the weights, so this device never sees new weights beside old memory.
Another device may, until its next pull: the cards go out in cohorts of a thousand, after the weights.

## Applies when

- A change touches `crates/koloda/src/domain/optimizer.rs`, `crates/koloda/src/domain/reschedule.rs`,
  `crates/koloda/src/repo/optimizer.rs`, `apply_algorithm_optimization`, the weights replay in `update_algorithm`,
  the deck replay in `update_deck` and `delete_algorithm`, `reschedule_algorithm_cards`, `reschedule_review_cards`, `koloda_host::optimizer`,
  or the desktop and phone calls that run them.
- A change alters how ts-fsrs stores a graded card's memory (stability, fast stability, difficulty),
  or how it turns memory into an interval: the desired retention, the fuzz, or the maximum interval.
- A change bumps the `fsrs` crate or ts-fsrs, or changes how ts-fsrs counts elapsed days or clips weights.
- A change touches the FSRS weight count or format on either side.

Scheduling changes that keep the model, the weight count, the day count, the clipping, and how memory becomes
an interval do not need this file.

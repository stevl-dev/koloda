# Reschedule due dates on applying optimized weights

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/RUST.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, docs/decisions/FSRS-OPTIMIZER.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/ALGORITHMS.md, crates/koloda-host/README.md, crates/koloda/src/repo/sync/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/ADD-HOST-COMMAND.md, libs/native-host/README.md
Flow: local

## Intent

When the user applies optimized weights, they can choose to reschedule due dates with the new weights.
Today new weights take effect only at each card's next grade, which can be months away for a mature card.
Anki offers "reschedule cards on change" when FSRS parameters change.

Today, at `main` `1e1cb22c`:

- `apply_algorithm_optimization` (`crates/koloda/src/repo/algorithms.rs:276`) writes the weights and a revision,
  then replays each card's reviews (`replay_card_memories`, `crates/koloda/src/domain/optimizer.rs:165`)
  and updates only `stability`, `stability_fast`, and `difficulty` on `cards`.
  Each changed card is captured as a `CardScheduling` sync payload, in the same transaction as the weights.
- `due_at`, `scheduled_days`, and the rest of the schedule stay as the TypeScript scheduler set them.
- `docs/specs/ALGORITHMS.md` (§Optimization) says so:
  "Due times, intervals, and the other scheduling numbers stay as they are, until each card's next grade."
- `docs/decisions/FSRS-OPTIMIZER.md` keeps scheduling in TypeScript (`@koloda/srs` over ts-fsrs).
  Rust writes only card memory, and a test pair pins the replay to what ts-fsrs stores
  (`replayed_memory_matches_what_the_scheduler_stores` and its TS twin).
- The apply UI is `libs/srs-react/src/lib/algorithms/optimize-algorithm.tsx` on desktop
  and `apps/mobile/src/components/optimize-preset.tsx` on the phone; the web app offers no optimization.

Done when:

- applying new weights offers a choice, asked on every apply: reschedule due dates (the default) or keep them;
- saving a change to desired retention or maximum interval in the editor offers the same choice;
- rescheduling sets each review-state card's due time from its recomputed memory and the preset's desired retention,
  counted from its last review, capped by the preset's maximum interval and with its fuzz;
- learning and relearning cards keep their steps;
- a card whose new due time is past is due at once;
- a reschedule adds no review; the algorithm's revision records the apply or the edit;
- the new due times reach other devices like a grade's, with no schema change
  (the `CardScheduling` field group already carries them);
- an apply that changes thousands of cards succeeds on a device in a sync space (question 5);
- `docs/specs/ALGORITHMS.md` (§Optimization, §Editing Algorithms, §Mobile App)
  and `docs/decisions/FSRS-OPTIMIZER.md` say all of the above.

Provenance: the backlog brief `tasks/backlog/reschedule-on-apply.md`, read at `main` `1e1cb22c`.

## Scope

In:

- The reschedule computation in Rust, pinned to what ts-fsrs 6.0.0 would give.
- Splitting the apply's sync capture into cohorts of 1,000 cards, which fixes the refusal past 5,000.
- The apply flow and the editor save on desktop and on the phone: the choice, and the write of the new schedule.
- The host commands the choice needs, with regenerated TS types.
- `docs/specs/ALGORITHMS.md`, `docs/decisions/FSRS-OPTIMIZER.md`, and the regenerated help corpus.

Out:

- New, learning, and relearning cards.
- Changing review rows, or adding a review that records the reschedule (question 4).
- Spreading overdue cards over several days (question 3).
- Rescheduling on a hand edit of the weights, fuzz, or steps (question 8).
- A schema change.
- The web app: it offers no optimization, and its editor saves as it does today.
- Setting due dates by hand (backlog `card-set-due-date`), and workload estimates (backlog `fsrs-workload-estimate`).

## Open questions

- [x] 1. Where are the new intervals computed? — Rust, in the apply transaction,
  with a test pair pinning the intervals to ts-fsrs as the memory replay is pinned.
  `docs/decisions/FSRS-OPTIMIZER.md` changes: Rust now also sets due times on a reschedule.
- [x] 2. Does changing desired retention by hand in the editor offer the same reschedule, as Anki does? — yes.
  The save runs in Rust on desktop and the phone; the web app keeps the editor as it is (question 8).
- [x] 3. A card whose new due time is already past becomes due at once.
  A large apply can flood today's reviews: spread the overdue cards over days, or warn with a count first? —
  neither: a card whose new due time is past becomes due at once, with no count shown first.
- [x] 4. Is the reschedule shown in a card's review history, since no review explains its new due time? — no.
  The algorithm's revision records the apply, and the spec says a reschedule adds no review.
  A rating-less review row would touch validation, sync, and every review reader;
  it belongs with backlog `card-set-due-date`, which needs the same row.
- [ ] 5. Thousands of `CardScheduling` writes in one apply: does the sync outbox handle them in one commit,
  or does it need batching? — batch: one `Capture` per 1,000 cards, as `delete_cards` and `reset_cards_progress` do
  (`crates/koloda-sync-proto/PROTOCOL.md` §Cohorts: a cohort holds at most 5,000 envelopes in 16 MiB).
  The weights and the revision go in the first cohort.
  Another device may show part of the reschedule until its next pull, as with a bulk delete.
  Today's apply opens one `Capture` for every recomputed card
  (`crates/koloda/src/repo/algorithms.rs:339`), so on a device in a sync space an apply that changes
  more than about 5,000 cards fails its transaction.
  The task fixes that too.
- [x] 6. Which is the default choice, and is it asked on every apply or remembered? — reschedule is the default,
  asked on every apply; nothing is remembered.
- [ ] 7. A card whose history the app does not hold from its first grade keeps its memory on apply.
  Is it rescheduled from its stored memory, or left as it is? — rescheduled from its stored memory and
  `last_reviewed_at`; a review-state card with no `last_reviewed_at` keeps its due time.
- [x] 8. Besides desired retention, which hand edits offer the reschedule: maximum interval? — yes,
  desired retention and maximum interval.
  Hand-edited weights are left out: they do not recompute memory today.

## Plan

- [x] 1. Compute a review card's rescheduled due time in Rust, pinned to ts-fsrs
  Goal: Add a pure function in `crates/koloda/src/domain/` that takes a review-state card's memory
  (`stability`, `stability_fast`, `difficulty`), `reps`, `last_reviewed_at`, its id, the algorithm content
  (retention, maximum interval, fuzz), and `now`, and returns the new `scheduled_days` and `due_at`.
  It must give what the ts-fsrs 6.0.0 pipeline built by `createFSRSScheduler` (`libs/srs/src/lib/algorithms-fsrs.ts`)
  would give for the same card: the FSRS-7 next interval for the memory and desired retention, then fuzz,
  then the maximum interval, with fractional days as configured.
  Fuzz is deterministic in ts-fsrs (`node_modules/ts-fsrs/dist/middlewares-*.mjs`):
  `getFuzzRange(interval, elapsedDays, maximumInterval)` with `FUZZ_RANGES`, then `fnv1a32` and `mulberry32`
  over the seed `` `${cardId}${reps}` ``; port those exactly, and read there which `reps` and `elapsedDays` it uses.
  For a reschedule, elapsed days run from `last_reviewed_at` to `now` in fixed 24-hour days, as the decision says.
  `due_at` is `last_reviewed_at` plus the interval; a result in the past stays in the past.
  Weights are clipped as `clipFSRS7Parameters` clips them, as the replay already does.
  The `fsrs` crate's `next_interval_for_state` computes in f32; if it disagrees with ts-fsrs on any pinned case,
  port the ts-fsrs FSRS-7 interval in f64 instead.
  Pin it with a test pair, as `replayed_memory_matches_what_the_scheduler_stores`
  (`crates/koloda/tests/domain/optimizer_replay_tests.rs`) and its twin (`libs/srs/src/lib/algorithms-fsrs.test.ts:287`)
  pin the replay: the same cases on both sides, fuzz on and off, intervals under 2.5 days, past the maximum
  interval, and a result already past `now`.
  The TS side computes the expected value from ts-fsrs, not from a copy of the Rust code.
  Update `docs/decisions/FSRS-OPTIMIZER.md`: Rust also sets due times when it reschedules,
  pinned the same way; name the new test pair and add the function to §Applies when.
  Constraints: `crates/koloda/src/domain/`, `crates/koloda/tests/domain/`, `libs/srs/src/lib/algorithms-fsrs.test.ts`,
  the decision. No repo, host, or UI change.
  Done when: `nx run koloda:test` and `nx run @koloda/srs:test` pass, with the pair passing on every case.
  Commit: Compute rescheduled due times in Rust, pinned to ts-fsrs
  Depends on: none

- [x] 2. Split the apply's sync capture into cohorts of 1,000 cards
  Goal: `apply_algorithm_optimization` (`crates/koloda/src/repo/algorithms.rs:276`) opens one `Capture` for every
  recomputed card, so on an enrolled database an apply that changes more than about 5,000 cards passes the cohort cap
  (`crates/koloda-sync-proto/PROTOCOL.md` §Cohorts: 5,000 envelopes in 16 MiB) and its transaction fails.
  Open a new `Capture` per 1,000 cards in the same transaction, as `delete_cards` (`DELETE_COHORT_CARDS`) and
  `reset_cards_progress` (`RESET_COHORT_CARDS`) do in `crates/koloda/src/repo/cards.rs`.
  The weights and the revision go in the first cohort.
  Replace the comment that the weights and the memory publish in one commit with what now holds:
  one local transaction, several cohorts, and another device may show part of the recompute until its next pull.
  Add an integration test on an enrolled database that applies to more than 2,000 cards
  and checks the cohorts' sizes; 5,001 cards took 14 s in a debug build, and the split fails it either way.
  Update `crates/koloda/src/repo/sync/README.md` (§Sync capture), which names the chunked write paths,
  and `docs/decisions/FSRS-OPTIMIZER.md` (§Why) where it says no device sees new weights beside old memory.
  Constraints: `crates/koloda/src/repo/algorithms.rs`, its integration tests, the two docs. Body line
  `Escapes: 88e6a394`.
  Done when: `nx run koloda:test` passes, with the new test failing before the change.
  Commit: Split the optimization apply's sync capture into cohorts of 1,000 cards
  Depends on: none

- [x] 3. Reschedule an algorithm's review cards in Rust, on apply and as a host command
  Goal: Add a repo function that, in a given transaction, sets `due_at` and `scheduled_days` with item 1's function
  for every card in state Review with a `last_reviewed_at`, in decks that use the algorithm.
  It writes only cards whose values change, leaves `updated_at` as a grade leaves it, and captures
  `CardScheduling` per changed card in cohorts of 1,000 cards (item 2).
  Learning, relearning, and new cards are not touched; nor are reviews.
  Add `reschedule: bool` to `ApplyAlgorithmOptimizationData`; when set, the apply reschedules after it recomputes
  memory, in its transaction.
  Add a host command `reschedule_algorithm_cards` (`agents/ADD-HOST-COMMAND.md`) that reschedules with the stored
  parameters, for the editor save in items 4 and 5; regenerate the TS types in `libs/native-host`.
  The desktop and phone apply calls pass `reschedule: false`, so behavior stays as it is until items 4 and 5.
  Integration tests: due times move on apply with the flag and stay without it; non-review cards and reviews stay;
  a card already holding the new schedule is not rewritten; the standalone command uses the saved retention and
  maximum interval; the capture splits past 1,000 cards.
  Constraints: `crates/koloda`, `crates/koloda-host`, `libs/native-host` (generated), the two apply call sites.
  Done when: `nx run koloda:test`, `nx run koloda-host:test`, and `bun run check:push` pass.
  Commit: Reschedule an algorithm's review cards on apply and on request
  Depends on: 1, 2

- [x] 4. Offer the reschedule on desktop
  Goal: In the optimize dialog (`libs/srs-react/src/lib/algorithms/optimize-algorithm.tsx`), New weights shows
  a "Reschedule due dates" option, on by default every time the dialog opens, and the apply passes it.
  In the algorithm editor (`libs/srs-react/src/lib/algorithms/algorithm.tsx`), when the unsaved changes include
  desired retention or maximum interval, the same option shows beside Save, on by default; after the save succeeds,
  a set option runs `reschedule_algorithm_cards`.
  Add the mutation to `OptimizerQueries` (`libs/core-react/src/lib/optimizer.ts`) and wire it in
  `apps/electron-react/src/app/optimizer-queries.ts`; the web leaves the atom null and shows no option.
  The mutations refresh the cards and lesson queries a reschedule changes (`docs/decisions/CACHE-REFRESH.md`).
  Strings go through Lingui with Russian translations (`agents/I18N.md`).
  Update `docs/specs/ALGORITHMS.md` (§Optimization, §Editing Algorithms): the choice, review cards only, from the
  last review with retention, maximum interval, and fuzz, past due times due at once, no review added,
  not in the web app; regenerate the help corpus (`bun run gen:help`).
  Tests in `optimize-algorithm.test.tsx` and the editor's tests: the option's default, the flag passed,
  the option shown only for retention or maximum interval changes, and absent without the optimizer atom.
  Constraints: `libs/srs-react`, `libs/core-react`, `apps/electron-react`, the spec, the help corpus.
  Done when: `bun run check:push` passes; the manual checks are listed for the human (`agents/VERIFY.md`).
  Commit: Offer to reschedule due dates on desktop
  Depends on: 3

- [x] 5. Offer the reschedule on the phone
  Goal: The same choice as item 4 in `apps/mobile/src/components/optimize-preset.tsx` and
  `apps/mobile/src/components/preset-editor.tsx`, through `apps/mobile/src/host/optimizer.ts`,
  on by default every time, with the phone's strings and translations.
  Update `docs/specs/ALGORITHMS.md` (§Mobile App) if the phone differs from desktop, regenerate the help corpus,
  and add device checks for both places to `apps/mobile/README.md` (§Device checks).
  Tests in `optimize-preset.test.tsx` and `preset-editor.test.tsx`, as in item 4.
  Constraints: `apps/mobile`, the spec, the help corpus.
  Done when: `bun run check:push` passes; the device checks are listed for the human.
  Commit: Offer to reschedule due dates on the phone
  Depends on: 3

## Outcome

Shipped all five Plan items, plus one fix commit from self-review.
Applying optimized weights offers "Reschedule due dates", on each time, on desktop and the phone (question 6).
Saving a change to desired retention or the maximum interval in the editor offers the same (questions 2 and 8).
A reschedule sets each review card's due time from its memory, desired retention, fuzz, and maximum interval,
counted from its last review, in Rust (question 1); past due times are due at once (question 3), and it adds no
review (question 4). Cards whose history the app does not hold from the first grade are rescheduled from the memory
they keep (question 7).
The crate's f32 interval matched ts-fsrs on all eleven pinned cases, so no f64 port was needed.
The apply's sync capture now splits into cohorts of 1,000 cards (question 5), which also fixes an apply past about
5,000 cards failing on a device in a sync space (`Escapes: 88e6a394`).
The phone's host method for the reschedule landed in item 4, since both hosts fill the same optimizer type.
The editor's reschedule runs after the save; a failed reschedule shows its error and keeps the save.

`bun run check:push` passed on the tip.
No app, e2e suite, or emulator ran; `tasks/DEFERRED.md` records the unrun checks.

Spec: docs/specs/ALGORITHMS.md
Review: not run — self-review only, blocking 1 (agents/FUNCTIONAL-SPECIFICATIONS.md §No chrome), nit 1 (crates/koloda/src/repo/sync/README.md §Sync capture, missing reschedule path)
Change rounds: 0

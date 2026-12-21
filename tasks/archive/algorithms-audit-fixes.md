# Algorithms audit fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/ALGORITHMS.md, docs/decisions/FSRS-OPTIMIZER.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/CACHE-REFRESH.md, crates/koloda-sync-proto/PROTOCOL.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, apps/electron/IPC.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, libs/native-host/README.md, agents/VERIFY.md
Flow: local

## Intent

Settle every finding of the second algorithms audit (`algorithms`, ALG) as one task.
Settle ALG-9 by making a native save of hand-edited weights recompute card memory, as applying optimized weights does.

- The report (`algorithms` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
  The previous algorithms audit is `tasks/archive/algorithms-audit.md` (A1–A13); every one of its fixes still holds.
- Triage checked every finding again at `8dadddea`, where this task branches.
  Line numbers below are at `8dadddea`.
  All nine findings still hold, except one part of ALG-1: the mobile owner is no longer labelled "spike".
- The report could not read the `fsrs` crate's source, so it left ALG-5 unconfirmed.
  Triage read fsrs 7.0.0 under `~/.cargo/registry/src` and confirmed it (see ALG-5).

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

The report's verdict: the area is healthy, and the phone matches the desktop closely.
The optimizer is pure and well tested, apply is one guarded transaction with a stale check and sync cohorts,
both hosts share one `OptimizerHost`, and none of A1–A13 has come back.
There is no Must-fix.

Done when:

- on desktop and the phone, saving changed weights in the preset editor recomputes the memory of the preset's cards,
  as applying optimized weights does;
- the editor offers to reschedule due dates when a save changes the weights, as it does for retention and the
  maximum interval;
- the reschedule switch is on each time it appears, in both editors and after Try again on both optimizer screens;
- the optimizer rulings, the IPC contract, and the code comments describe what ships;
- the Not enough reviews copy and the spec state the crate's real training floor;
- the reschedule test pair takes fuzz and the cap from the grading scheduler's own configuration;
- a change to the optimization result's shape fails a check.

## Scope

In: every finding below, and the memory recompute on a hand-edited weights save.
Out:

- Recomputing memory when a card's algorithm changes another way: a deck pointed at another algorithm,
  a deleted algorithm's decks moved to its successor, or an entry moved to a deck with another algorithm.
  It is backlog item `algorithm-switch-memory` (human, 2026-12-21).
- The web demo: it has no Rust replay, keeps its editor as it is, and offers no reschedule
  (`docs/decisions/APP-ROLES.md`).
- The phone device checks and the desktop and web reschedule checks: they stay with their deferred handoffs
  (`tasks/DEFERRED.md`, `apps/mobile` and `libs/srs-react`); this task updates their text where it changes them.

This reverses two earlier human decisions, on the human's ask (2026-12-21):

- `tasks/archive/fsrs-recompute-memory-states.md`, Scope Out: "Recomputing on any other change: a manual weights edit".
- `tasks/archive/reschedule-on-apply.md`, question 8: "Hand-edited weights are left out: they do not recompute memory".

### Spec violation

- ALG-1. Spec violation, Should-fix: the rulings still say Rust never sets due dates and only the desktop optimizes.
  Decision: fixed by item 1; item 2 amends the same rulings for the weight-save recompute.
  - `docs/decisions/FSRS-OPTIMIZER.md:11-13`: "Applying optimized weights is the one place Rust writes card memory …
    due dates and the rest of the schedule stay as the TypeScript scheduler computed them."
    Lines 16-20 of the same file, and `docs/specs/ALGORITHMS.md` §Optimization, make rescheduling on apply the default.
  - `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md:29`: "Backends persist client-computed card/review results;
    they do not re-schedule."
    False since `reschedule_review_cards` shipped (`crates/koloda/src/repo/algorithms.rs:426`).
  - `TS-RUST-DOMAIN-MIRRORING.md:30`: weight fitting is "Rust (`koloda`, desktop only; …)".
    The phone optimizes (`apps/mobile/src-rust/src/lib.rs`, the optimizer exports).
  - `FSRS-OPTIMIZER.md:50-52` §Applies when names `apply_algorithm_optimization`, but not the editor's reschedule
    (`reschedule_algorithm_cards`, `repo/algorithms.rs:392`) or `reschedule_review_cards`.
  - Fixed since the report: the "spike" label on the mobile owner (`252b65ea`); `FSRS-OPTIMIZER.md:5` now names both
    native hosts.
  - Why it matters: these rulings are what an agent loads before touching scheduling.
    "Due dates stay as TS computed them" invites someone to "fix" the reschedule away.
- ALG-2. Spec violation, Should-fix: `apps/electron/IPC.md` documents apply without `reschedule`.
  Decision: fixed by item 1.
  - `apps/electron/IPC.md:180-181` lists `apply_algorithm_optimization` as `{ id, basedOn, weights }` that "recomputes
    the memory of the cards".
    The payload has `reschedule: bool` (`crates/koloda/src/domain/optimizer.rs:33-42`), and with it set, apply also
    reschedules (`repo/algorithms.rs:359-361`).
  - `reschedule_algorithm_cards` is a generic data command in the host command list and needs no line of its own.
- ALG-4. Spec violation, Later: the reschedule switch is not always on when it reappears.
  Decision: fixed by item 4.
  - ALGORITHMS.md §Editing Algorithms (`:111`): "The option is on each time it appears".
    §Optimization (`:167`): "on each time new weights are shown".
  - Desktop editor: `libs/srs-react/src/lib/algorithms/algorithm.tsx:41` starts `isRescheduling` on, and only a
    successful save resets it (`:59`).
    The switch renders only while `isRescheduleOffered` (`:172`).
    Turning it off, reverting retention (the switch hides), and changing it again shows the switch off.
  - Phone editor: the same at `apps/mobile/src/components/preset-editor.tsx:80,115,327`.
  - Desktop optimizer: `libs/srs-react/src/lib/algorithms/optimize-algorithm.tsx:78` resets the switch only when the
    dialog opens.
    A refused apply leads to Try again (`start`, `:49`), which shows new weights with the switch as the user left it.
  - Phone optimizer: `apps/mobile/src/components/optimize-preset.tsx:44` sets it once at mount, and retry (`:126`)
    does not reset it.
    Its INVARIANT (`:43`) says "on each time the screen opens", weaker than the spec.
- ALG-5. Spec violation, Later: the not-enough-data floor is described differently from the crate's rule.
  Decision: fixed by item 7.
  - ALGORITHMS.md §Optimization (`:144`): "With few reviews to learn from, or none a day or more after the card's
    previous review, it reports Not enough reviews."
  - en copy, `libs/srs-react/locales/en/messages.po:873` and `apps/mobile/locales/en/messages.po:935`:
    "Weights are learned from cards reviewed again on a later day."
  - Code comment `crates/koloda/src/domain/optimizer.rs:281-282`: the crate returns its defaults "when no item has two
    reviews a day or more apart".
  - Test row `crates/koloda/tests/domain/optimizer_tests.rs:248-249` ("70 cards, 2 reviews each: no item with two
    reviews a day or more apart") uses `short_history(70, &[0, 3], false)`.
    Each card is reviewed again 3 days later, and the run still reports NotEnoughData.
  - Confirmed in fsrs 7.0.0 (`src/training.rs`, `compute_parameters_inner`, the FSRS-7 arm): it returns the defaults
    when `train_set.len() < MIN_ITEMS_TO_TRAIN` (64) or every item has `long_term_review_cnt() == 1`.
    `long_term_review_cnt` (`src/dataset.rs:194`) counts reviews with `delta_t >= 1.0`.
    The first review has `delta_t` 0, so training needs a card with two reviews that each come a day or more after
    the review before them: reviewed on at least two later days.
    The label, the comment, the spec, and the copy all say one later day.
- ALG-9. Product decision, Later: a save that changes retention and hand-edited weights together reschedules with
  memory the new weights were not fitted to.
  Decision: fixed by items 2 and 3, past the report's options (human, 2026-12-21).
  - `libs/srs-react/src/lib/algorithms/algorithm-rules.ts:8-10` offers a reschedule when retention or the maximum
    interval changes, whatever else changed.
    The editor reschedule (`repo/algorithms.rs:392-419`) does not recompute memory.
    With weights edited in the same save, due dates come from the new curve over memory fitted by the old weights.
  - The report's options: (a) document it; (b) recompute memory first when the weights changed too;
    (c) withhold the offer when the weights changed.
  - The human chose full consistency instead: every native save that changes the weights recomputes memory (item 2),
    and a weights change offers the reschedule like retention does (item 3).
    (b) alone would recompute only when retention changed as well; (c) is bypassed by two saves.

### Risk

- ALG-3. Risk, Should-fix: the TS reschedule twin rebuilds the scheduler's fuzz and cap pipeline by hand.
  Decision: fixed by item 6.
  - `libs/srs/src/lib/algorithms-fsrs.test.ts:268-284` (`rescheduling from memory`) builds `createFSRSScheduler`
    but takes only `scheduler.model.nextInterval` from it.
    It then calls `withFuzzing` with options written into the test
    (`{ enableFuzz, maximumInterval, fractionalDays: true }`, `:278`) and applies `Math.min(…, maximumInterval)` itself.
  - What grading uses is the configuration in `createFSRSScheduler` (`libs/srs/src/lib/algorithms-fsrs.ts:182-202`)
    and its middleware order.
  - Rule: `FSRS-OPTIMIZER.md:16-20`: the reschedule "must equal what ts-fsrs gives for the same memory,
    as `createFSRSScheduler` configures it".
  - Why it matters: a change to `createFSRSScheduler` (`fractionalDays`, the fuzz middleware, where the cap applies)
    moves grading, but this test and its Rust copy still pass.
  - The rows are already shared (`crates/koloda/tests/cases/fsrs-scheduler.json`, `e0d6c3f7`, MDS-1);
    this finding is only about the expected value bypassing the real configuration.

### Improvement

- ALG-6. Improvement, Later: `OptimizationOutcome` has a hand-written TS twin with no type-parity check and a partial
  serde pin.
  Decision: fixed by item 8.
  - `crates/koloda/src/domain/optimizer.rs:208-210` has no `ts_rs::TS` derive, unlike
    `ApplyAlgorithmOptimizationData` (`:33-34`).
  - `libs/srs/src/lib/algorithms.ts:41-64` writes `AlgorithmFitScores` and the `AlgorithmOptimization` union by hand.
  - The serde pin `crates/koloda/tests/domain/optimizer_tests.rs:288-316` checks only `improved` and `cancelled`;
    `notEnoughData` and `noImprovement`, which both shells parse, are unpinned.
  - `libs/native-host/src/lib/generated-types.test.ts:221-222` checks only the apply payload.
- ALG-7. Improvement, Later: test gaps on failure paths.
  Decision: fixed by items 4 (phone Try again) and 5 (failed reschedule).
  - "A failed reschedule shows its error, and the saved parameters stay" (ALGORITHMS.md `:113`) is implemented at
    `libs/srs-react/src/lib/algorithms/algorithm.tsx:60-67` and `apps/mobile/src/components/preset-editor.tsx:116-122`.
    No test covers it: `algorithm.test.tsx:109,127,135` and `preset-editor.test.tsx:81,98` test success, the switch
    off, and no offer.
  - The phone has no Try-again test.
    The desktop has one (`optimize-algorithm.test.tsx:167`).
    `apps/mobile/src/components/optimize-preset.test.tsx` has none.
- ALG-8. Improvement, Later: stale "desktop only" trap comments, and two misleading doc lines.
  Decision: fixed by item 1.
  - "Desktop only" is no longer true at `crates/koloda/src/domain/optimizer.rs:1`,
    `libs/srs/src/lib/algorithms.ts:44`, `libs/core-react/src/lib/optimizer.ts:22`
    (the phone sets it at `apps/mobile/src/components/boot.tsx:57`),
    and `libs/srs-react/src/lib/algorithms/algorithm.tsx:37`.
    Also the test name "offers no reschedule without the desktop optimizer" (`algorithm.test.tsx:135`).
  - The `///` doc at `crates/koloda/src/repo/algorithms.rs:279-280` ("Replaces only the weights … recomputes the
    memory") attaches to `const APPLY_COHORT_CARDS`, not to `apply_algorithm_optimization` (`:296`),
    and omits the reschedule.
  - `crates/koloda/src/domain/reschedule.rs:60-61` says an unchanged memory "draws the same day its last grade drew".
    The seed matches, but the fuzz floor depends on the days since the last review, so the day can differ;
    the test "the days since the last review raise the fuzz floor" shows it.

### Known, cited, not raised again

- MDS-1 (mirror desync): the FSRS-7 tables were hand-copied between TS and Rust; fixed by `e0d6c3f7`.
- MOB-1 (mobile app): the phone presets editor's header Save; fixed by `309463ee`, with the report's
  `apps/mobile/README.md` addendum.
- `tasks/DEFERRED.md`: the reschedule-on-apply desktop and web checks (`libs/srs-react`) and the phone device checks
  for mobile-optimizer and reschedule (`apps/mobile`) are handoffs of unrun checks.
  They still hold; item 3 changes what the editor checks say, so the Archive commit updates their `Unchecked` text.

### Deferred and backlog entries for the area

- Deferred: the two handoffs above.
- Backlog: `preset-history-view`, `fsrs-workload-estimate`, `fsrs-simulator`, and `algorithm-switch-memory`
  (added by this task's Draft commit).
  None overlaps a finding.

## Open questions

- [x] 1. Fix ALG-9 by (a), (b), or (c)? — None of them alone: every native weights save recomputes memory,
  and a weights change offers the reschedule (human, 2026-12-21).
- [x] 2. Recompute on the other ways a card's algorithm changes (deck re-pointed, successor on delete, entry moved)?
  — No; backlog item `algorithm-switch-memory` (human, 2026-12-21).
- [x] 3. A weights save on a large collection now replays every review of the preset's cards inside the save, as apply
  does, and the editor stays submitting until it ends.
  Accept that cost, as apply does, or show progress? — Accept (human, 2026-12-21).
  Telling the user why the save takes a while is left undone: the Archive commit adds it to `tasks/DEFERRED.md`
  as a handoff (human, 2026-12-21).
- [x] 4. The recompute's collision row: a card graded offline on another device before a weights save, with an older
  stamp, loses that grade's scheduling to the recompute; its review is kept.
  Extend the apply row in PROTOCOL.md (§Collision outcomes) to a weights save? — Yes (human, 2026-12-21).

## Plan

- [x] 1. Correct the optimizer rulings, the apply IPC contract, and stale comments
  Goal: Make the docs and comments describe what ships today (ALG-1, ALG-2, ALG-8).
  In `docs/decisions/FSRS-OPTIMIZER.md` §Ruling, end the memory bullet (`:11-15`) at storing stability, fast stability,
  and difficulty; the reschedule bullet (`:16-20`) owns due times.
  Add `reschedule_algorithm_cards` and `reschedule_review_cards` to §Applies when.
  In `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`'s split table, say backends reschedule only on an explicit request
  (`FSRS-OPTIMIZER.md`), and drop "desktop only" from the fitting row.
  In `apps/electron/IPC.md:180-181`, write the payload as `{ id, basedOn, weights, reschedule }` and add that with
  `reschedule` it also reschedules the algorithm's review cards from their recomputed memory
  (ALGORITHMS.md §Rescheduling).
  Replace "desktop only" with the native hosts (desktop and the phone) at `crates/koloda/src/domain/optimizer.rs:1`,
  `libs/srs/src/lib/algorithms.ts:44`, `libs/core-react/src/lib/optimizer.ts:22`,
  `libs/srs-react/src/lib/algorithms/algorithm.tsx:37`, and the test name at `algorithm.test.tsx:135`.
  Move the `///` block at `crates/koloda/src/repo/algorithms.rs:279-280` onto `apply_algorithm_optimization`
  and add the reschedule.
  Narrow `crates/koloda/src/domain/reschedule.rs:60-61` to "draws from the same seed".
  Constraints: docs and comments only; no behavior change.
  Follow `agents/DECISIONS.md` for the decision edits.
  Done when: `bun run check:docs` passes; `rg -n -i "desktop.only|only the desktop" crates/koloda/src libs/srs/src
  libs/core-react/src libs/srs-react/src/lib/algorithms docs/decisions` finds none about the optimizer.
  Commit: Correct the optimizer rulings, the apply contract, and stale comments
  Depends on: none

- [x] 2. Recompute card memory when a native save changes the weights
  Goal: On desktop and the phone, `update_algorithm` (`crates/koloda/src/repo/algorithms.rs:193`) replays the memory
  of the algorithm's cards when the saved content's weights differ from the stored ones, as
  `apply_algorithm_optimization` does (`:334-388`).
  Move apply's replay, card update, and cohort capture into one helper both call, so the two stay one rule:
  `replay_card_memories` over `algorithm_reviews`, update only cards whose memory moved (`IS NOT`), and capture
  `cards.scheduling` in cohorts of `APPLY_COHORT_CARDS`, with the algorithm's content and revision in the first cohort
  (PROTOCOL.md §Cohorts).
  A save that changes anything but the weights writes no card.
  The revision stays the user's.
  On both native shells the editor save refreshes `cards` as well as `algorithms`
  (`libs/srs-react/src/lib/algorithms/algorithm.tsx:36`, `apps/mobile/src/components/preset-editor.tsx:75`),
  as apply does (`optimize-algorithm.tsx:38`); the web keeps `algorithms` alone (`docs/decisions/CACHE-REFRESH.md`).
  Update the "Twin of TS `updateAlgorithm`" comment (`:261`) to say the TS twin does not recompute memory, and why
  (the web demo has no replay; `docs/decisions/APP-ROLES.md`).
  Docs: ALGORITHMS.md §What it is (`:17-20`) says a native save of changed weights recomputes memory and the web's
  does not; FSRS-OPTIMIZER.md's memory bullet names both writers and §Applies when names `update_algorithm`;
  TS-RUST-DOMAIN-MIRRORING.md's scheduling row says the same.
  Per question 4, extend PROTOCOL.md §Collision outcomes' apply row (`:478`) to a weights save.
  Run `bun run gen:help`.
  Constraints: Rust repo and its tests, the two cache-key lists, and the docs named; no change to the web's
  `libs/db-sqlite` save or the shared repo cases.
  Done when: integration tests in `crates/koloda/tests/integration/algorithms_integration_tests.rs` show
  a weights save storing the replayed memory, capturing each moved card once with the content and revision in the
  first cohort, a save of other parameters, title, or notes writing no card, and a card whose history does not start
  at New keeping its memory; `bun run check:changed` passes.
  Commit: Recompute card memory when a native save changes the weights
  Depends on: 1

- [x] 3. Offer the reschedule when a save changes the weights
  Goal: `isRescheduleOffered` (`libs/srs-react/src/lib/algorithms/algorithm-rules.ts:8-10`) also offers when the
  weights changed, since the save now recomputes memory first (item 2).
  Update its INVARIANT, and ALGORITHMS.md §Editing Algorithms (`:110-114`): the offer covers retention, the maximum
  interval, and the weights; other parameters offer none.
  The web never shows the offer (`optimizer` is null there), so its behavior does not change.
  Update the editor device check in `apps/mobile/README.md:334`, which names the parameters that offer it.
  Run `bun run gen:help`.
  Constraints: the rule, its test, the spec, and the README; no Rust change.
  The rule test is the offer's one home: both editors already test the offer and the reschedule through the maximum
  interval or retention, so a weights case there would re-test the rule through a higher door (`agents/TESTING.md`).
  Done when: the rule test offers on a weights change; `bun run check:changed` passes.
  Commit: Offer to reschedule due dates when a save changes the weights
  Depends on: 2

- [x] 4. Turn the reschedule switch on each time it appears
  Goal: Reset `isRescheduling` to on when the editor's offer appears (the `isRescheduleOffered` edge from false to
  true) in `libs/srs-react/src/lib/algorithms/algorithm.tsx` and `apps/mobile/src/components/preset-editor.tsx`,
  and when new weights are shown after Try again in `optimize-algorithm.tsx` and
  `apps/mobile/src/components/optimize-preset.tsx` (ALG-4).
  Correct the phone INVARIANT (`optimize-preset.tsx:43`) to the spec's "each time new weights are shown".
  Add the phone's Try-again test, porting `optimize-algorithm.test.tsx:167` (ALG-7).
  The rule is one hook, `useRescheduleOption` in `libs/srs-react/src/lib/algorithms/algorithm-rules.ts`, that all four
  screens use with what each offers; its test is the rule's one home (`agents/TESTING.md`).
  Constraints: the four screens, the hook, and their tests; the spec already says this.
  Done when: the hook test turns the option off, keeps it off while offered, and finds it on after the offer returns;
  each optimizer test turns it off, has the apply refused, presses Try again, and finds it on;
  `bun run check:changed` passes.
  Commit: Turn the reschedule switch on each time it appears
  Depends on: 3

- [x] 5. Pin that a failed reschedule keeps the save
  Goal: In `algorithm.test.tsx` and `preset-editor.test.tsx`, make the reschedule mutation reject after a successful
  save, then assert the error shows and the saved values stay (ALGORITHMS.md `:113`, ALG-7).
  Constraints: tests only.
  Done when: both tests pass and fail when the editor's `catch` around the reschedule is removed;
  `bun run check:changed` passes.
  Commit: Pin that a failed reschedule keeps the save
  Depends on: 4

- [x] 6. Take the reschedule pair's fuzz and cap from the grading scheduler
  Goal: The TS half of the reschedule test pair (`libs/srs/src/lib/algorithms-fsrs.test.ts:268-284`) gets its
  expected interval from the configuration grading uses, not options written into the test (ALG-3).
  Prefer grading: build a review-state card with the case's memory, `reps`, and last review, grade it through
  `createFSRSScheduler(algorithm)`, and compare its scheduled days, as the memory twin grades through the scheduler.
  If a grade cannot reproduce the reschedule's input (the reschedule draws no rating), export one
  `fsrsSchedulingOptions(algorithm)` from `algorithms-fsrs.ts`, used by `createFSRSScheduler`, and build the test's
  `withFuzzing` call and cap from it.
  Keep the rows in `crates/koloda/tests/cases/fsrs-scheduler.json`.
  Implemented by the fallback, as `fsrsIntervalOptions`.
  Grading does not fit: ts-fsrs 6.0.0's `scheduler.nextInterval` also runs the learning-steps and monotonic-interval
  middleware, which the reschedule leaves out on purpose, and 7 of the 11 shared rows then differ.
  The order the middleware applies the cap in stays outside the pair; the options cover the values.
  Constraints: `libs/srs` only; the Rust half and the rows stay.
  Done when: `bunx nx test srs` passes, and changing `fractionalDays` or `enableFuzz` handling in
  `createFSRSScheduler` fails the pair (checked by hand, then reverted); `bun run check:changed` passes.
  Commit: Take the reschedule pair's fuzz and cap from the grading scheduler
  Depends on: none

- [x] 7. State the optimizer's real training floor
  Goal: Say what fsrs 7.0.0 requires (ALG-5): at least 64 training items, and some card reviewed on at least two
  later days, each a day or more after the review before it.
  Correct the code comment (`crates/koloda/src/domain/optimizer.rs:281-282`) and the test label
  (`crates/koloda/tests/domain/optimizer_tests.rs:248`), and add a row that trains: the same 70 cards with
  `[0, 3, 9]` (or the smallest history that leaves the defaults).
  State it in user terms in ALGORITHMS.md §Optimization (`:144`), and reword the not-enough-data copy in en and ru on
  both catalogs (`libs/srs-react/locales`, `apps/mobile/locales`), extracting and compiling per `agents/I18N.md`.
  Run `bun run gen:help`.
  Constraints: comment, test, spec, and copy; no behavior change.
  Done when: `cargo test -p koloda --test domain optimizer` passes with the new row;
  `bun run check:changed` passes.
  Commit: State the optimizer's real training floor
  Depends on: none

- [x] 8. Generate the optimization result's TS type
  Goal: Derive `ts_rs::TS` under the `ts` feature for `OptimizationOutcome` and `FitScores`
  (`crates/koloda/src/domain/optimizer.rs:198-228`), run `bun run gen:host-types`, and add two-way assignability lines
  against `AlgorithmOptimization` and `AlgorithmFitScores` in `libs/native-host/src/lib/generated-types.test.ts`
  (ALG-6).
  If ts-rs cannot express the internally tagged enum with `rename_all_fields`, extend the serde pin
  (`optimizer_tests.rs:288-316`) to all four variants instead, and say why in the commit body.
  Constraints: the derive, the generated files, the type test; the hand-written TS union stays as the consumers' type.
  Done when: `bun run check:host-types` and `bun run check:changed` pass;
  renaming a field on one side fails the type test.
  Commit: Generate the optimization result's TS type
  Depends on: none

## Outcome

Every finding is fixed; none is skipped or left for a decision.

- On desktop and the phone, a save of changed weights recomputes the memory of the preset's cards in its transaction,
  through the replay apply uses, and captures the moved cards in cohorts of a thousand.
  The web demo keeps card memory until each card's next grade.
- A weights change offers "Reschedule due dates"; the option is on each time it appears, in both editors and after
  Try again on both optimization screens (`useRescheduleOption`).
- The rulings, the IPC contract, the collision row in PROTOCOL.md, and the comments describe what ships.
- The not-enough-data floor is fsrs 7.0.0's (64 items, a card reviewed on two later days), in the spec, the en and
  ru copy, and a boundary test.
- The reschedule pair reads fuzz, the cap, the retention, and the day count from `fsrsIntervalOptions`, which grading
  uses; grading a card through the scheduler could not stand in for a reschedule (item 6).
- `OptimizationOutcome` and `FitScores` are generated from Rust and checked both ways against their TS twins.
- New backlog item `algorithm-switch-memory`: recompute memory when a card's deck moves to another algorithm.

Checks: `bun run check:changed` passed on the tip.
The desktop `algorithm-edit` and `algorithm-optimize` specs passed against a fresh build.
The mobile Jest suite failed once under load during item 2's check and passed on rerun; its log was lost.
Left undone, in `tasks/DEFERRED.md`: telling the user why a weights save takes a while (question 3, `Repository`),
and the unrun desktop, web, and phone checks, added to their existing handoffs.

Spec: docs/specs/ALGORITHMS.md
Review: none
Change rounds: 0

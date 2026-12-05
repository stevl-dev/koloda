# Optimize a preset's weights on the phone

Status: done
Guides: docs/specs/ALGORITHMS.md, docs/decisions/FSRS-OPTIMIZER.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/electron/README.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, agents/VERIFY.md
Flow: remote

## Intent

The phone's preset editor offers optimization as desktop's algorithm editor does (`docs/specs/ALGORITHMS.md`
§Optimization): the user starts it, sees its progress, can cancel it, and applies or discards new weights.
Today the editor "has no optimization, and shows nothing in its place" (`docs/specs/ALGORITHMS.md` §Mobile App).

Source: the `tasks/DEFERRED.md` handoff "optimize a preset's weights on the phone", from
`tasks/archive/mobile-algorithms-templates.md`, question 2.
It was deferred because desktop's run reports progress through a JS callback
(`apps/electron/src-rust/src/lib.rs`, `optimize_algorithm`), and the phone takes no callbacks from Rust
(`apps/mobile/README.md` §Findings, 2026-11-25; `src-rust/src/sync.rs` `EventQueue` says why).
So the phone's JS polls the run's progress instead.

What exists at `361a74fe`:

- `koloda` trains in Rust (`koloda::domain::optimizer`, the `fsrs` crate); the crate is not behind a feature, so the
  phone's library already links it, and the Android release build passes with it.
- Desktop's `OptimizerHost` (`apps/electron/src-rust/src/optimizer.rs`) registers runs by request id, cancels them,
  and runs one on its own worker, reporting `(current, total)` to a plain Rust callback; only the type alias
  `ProgressCallback` is napi.
- Applying is already a data command both hosts dispatch: `apply_algorithm_optimization` (`crates/koloda-host`).
- The UI contract is `OptimizerQueries` in `@koloda/core-react` (`optimizeAlgorithm` with `onProgress` and an
  `AbortSignal`, and `applyOptimizationMutation`), behind `optimizerQueriesAtom`, which only desktop sets.
  Desktop's dialog (`libs/srs-react` `OptimizeAlgorithm`) is DOM; the phone draws native views, so it needs its own.

Done when the phone's preset editor offers Optimize, shows a run's progress, results, and scores as desktop does,
cancels a run when the user goes back, and applies new weights; and the specs and device checks say so.

## Scope

In:

- `koloda_host::optimizer`: desktop's `OptimizerHost`, shared by both hosts as the sync host is, plus a progress
  read by request id for a host whose JS polls.
- The phone's façade: start, poll, and cancel exports, on an optimizer worker of their own.
- `apps/mobile/src/host`: an `OptimizerQueries` that polls, set into `optimizerQueriesAtom`.
- The phone's UI: Optimize on the preset editor, and an optimize screen with progress, Cancel, the result, the two
  scores, and Apply or Discard; English and Russian.
- `docs/specs/ALGORITHMS.md` §Mobile App and §Optimization, `docs/decisions/FSRS-OPTIMIZER.md` (it says "on the
  desktop"), `docs/decisions/HOST-COMMANDS.md` (the optimizer joins the shared host code), the READMEs, and the
  phone's device checks.

Out:

- Any change to training, scoring, applying, or their results (`koloda::domain::optimizer`).
- Running optimization in the background or after the app leaves the foreground; Android may freeze a background
  app, and the run resumes or is cancelled as the platform allows (open question 2).
- iOS (its own `tasks/DEFERRED.md` handoff).
- Running the device checks; they join the existing device-check handoff in `tasks/DEFERRED.md`.

## Open questions

- [x] Is the optimize flow its own screen, pushed from the editor like Clone, or a sheet over the editor?
  The plan uses a screen (`preset/[id]/optimize`): going back from it cancels a running optimization, as closing
  desktop's dialog does. — a screen, as planned (approved with the plan).
- [x] What happens to a run when the app goes to the background?
  The plan does nothing special: the run goes on while the process lives, and the screen shows its result on return.
  §Mobile App would say only that leaving the screen cancels it.
  — nothing special, as planned (approved with the plan).
- [x] How often does JS poll progress? The plan polls every 250 ms, near desktop's 200 ms progress interval.
  — 250 ms (approved with the plan).

## Plan

- [x] 1. Share the optimizer host through koloda-host
  Goal: move `OptimizerHost` and `ProgressReporter`, with their tests, from `apps/electron/src-rust/src/optimizer.rs`
  into `crates/koloda-host/src/optimizer.rs` (`koloda_host::optimizer`).
  Add `OptimizerHost::progress(&self, request_id) -> Option<(usize, usize)>`: the run's `progress_counts` while it
  is registered, `None` once it ended or was never registered; with a unit test.
  The desktop addon keeps `ProgressCallback` and the napi wrapping in `lib.rs`; its `optimizer.rs` goes if nothing
  napi-specific is left in it.
  Update `docs/decisions/HOST-COMMANDS.md` (the FSRS optimizer leaves the list of host-kept code; the shared
  optimizer host lives in `koloda-host`, outside `dispatch`), `crates/koloda-host/README.md`, and
  `apps/electron/README.md`.
  Constraints: no change to desktop's IPC or behavior. `koloda-host` gains no dependency it does not already have.
  Done when: `nx run koloda-host:test` and `nx run @koloda/electron:test-rust` pass; `bun run check:push` passes;
  with the human's approval, `apps/electron-e2e/src/algorithm-optimize.spec.ts` passes.
  Commit: Share the optimizer host through koloda-host
  Depends on: none

- [x] 2. Run optimizations through the phone's façade
  Goal: `KolodaMobile` gains an optimizer worker (`koloda-optimizer`, from `koloda_host::worker`) and three exports:
  `optimize_algorithm(request_id, id) -> String` (the outcome as JSON, in the shape desktop returns),
  `algorithm_optimization_progress(request_id) -> Option<String>` (`{ current, total }` JSON, `None` when the run is
  not registered or has no total yet), and `cancel_algorithm_optimization(request_id)`.
  A fourth, synchronous export, `register_algorithm_optimization(request_id)`, registers the run before JS starts
  it: an async export runs only once JS polls its future, so a cancel right after the start could miss the run.
  Progress, cancel, and register do not queue.
  Regenerate and commit the bindings (`nx run @koloda/mobile-native:bindings`).
  Add `apps/mobile/src/host/optimizer.ts`: `createOptimizerQueries()` returns an `OptimizerQueries` whose
  `optimizeAlgorithm` mints a request id, registers and starts the run, polls progress every 250 ms until the run settles, calls
  `onProgress` when it moves, and cancels on abort; `applyOptimizationMutation` dispatches
  `apply_algorithm_optimization`.
  Set it into `optimizerQueriesAtom` where the phone sets `aiRuntimeAtom`.
  Tests: façade Rust tests (a run's outcome crosses as desktop's JSON; a cancel before the run starts resolves
  `cancelled`; progress is `None` for an unknown id) and Jest tests for the poll loop with fake timers
  (progress reported once per change, polling stops when the run settles, abort cancels).
  Constraints: no screen changes in this item.
  Done when: `nx run @koloda/mobile:test-rust` and `nx run @koloda/mobile:test` pass; `bun run check:push` passes;
  the Android workflow passes on the pushed commit.
  Commit: Run optimizations through the phone's façade
  Depends on: 1

- [x] 3. Optimize a preset from the phone's editor
  Goal: the preset editor shows Optimize, unavailable while the editor has unsaved changes, as §Optimization says.
  It opens a screen (`app/preset/[id]/optimize.tsx`, component in `src/components`) that starts the run at once
  and shows: progress while it runs, with Cancel; then Not enough reviews, Already the best fit, or New weights,
  the reviews used and the two error scores for the last two, and Apply and Discard for new weights.
  Going back cancels a running optimization. Apply saves through `applyOptimizationMutation`, refreshes the
  algorithm and its cards, and returns to the editor; a refused apply shows its error on the screen.
  Discard returns to the editor and changes nothing.
  Reuse the desktop dialog's wording where the phone has no reason to differ; add the messages in English and
  Russian (`agents/I18N.md`).
  Update `docs/specs/ALGORITHMS.md`: §Optimization names the mobile app beside desktop, and §Mobile App replaces
  "It has no optimization" with how the phone offers it.
  Update `docs/decisions/FSRS-OPTIMIZER.md` ("on the desktop" becomes the native hosts) and add device checks for
  optimizing to `apps/mobile/README.md` §Device checks.
  Tests: Jest component tests for each result, Cancel and back during a run, Apply and its refusal, and Optimize
  unavailable with unsaved changes.
  Constraints: no change to desktop's dialog or to `libs/srs-react`.
  Done when: `nx run @koloda/mobile:test` passes; `bun run check:push` passes; a Metro bundle and the Android
  workflow pass on the pushed commit.
  Commit: Optimize a preset from the phone's editor
  Depends on: 2

## Outcome

The phone optimizes a preset's weights as desktop does.
Optimize weights on the preset editor, unavailable with unsaved changes, opens a screen that starts the run at once,
shows its progress, and shows the result, the reviews used, and the two scores, with Apply and Discard or Close.
Cancel and going back cancel the run; a refused apply shows its error with Try again.
Both hosts run one `OptimizerHost`, now in `koloda_host::optimizer`; desktop keeps only its napi progress callback.
The phone's façade gained `register_algorithm_optimization`, `optimize_algorithm`,
`algorithm_optimization_progress`, and `cancel_algorithm_optimization`, on a `koloda-optimizer` worker.
JS polls progress every 250 ms (`apps/mobile/src/host/optimizer.ts`).
The register call was not in the approved plan: an async export runs only once JS polls its future, so a cancel
right after the start could miss the run; item 2 records it.
`docs/specs/ALGORITHMS.md`, `docs/decisions/FSRS-OPTIMIZER.md`, `docs/decisions/HOST-COMMANDS.md`,
`docs/help/CONCEPTS.md`, and the READMEs say so, and `apps/mobile/README.md` gained a device check for optimizing.

Checked: `bun run check:push` on every item, CI `checks` and the Android workflow on each item's commit,
a Metro bundle (`nx run @koloda/mobile:bundle`), and the desktop optimize e2e spec
(`apps/electron-e2e/src/algorithm-optimize.spec.ts`).
How long training takes on a phone, and whether the app stays responsive, is untested; the device check asks, and it
joins the device-check handoff in `tasks/DEFERRED.md`.

Spec: docs/specs/ALGORITHMS.md
Review: blocking 2 (CODE-DOCUMENTATION §Strict Commenting Rules, twice: a prop comment and a getter doc that narrate)
Change rounds: 0

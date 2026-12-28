# Testing Guide for AI Agents

This guide defines which tests to write when implementing a change.
It covers unit and integration tests across `libs/`, `apps/`, and the Rust crates.
The Playwright e2e suites are out of scope; they follow their own specs in `apps/web-e2e` and `apps/electron-e2e`.
The two suites deliberately mirror each other flow for flow; keep the platform transports separate,
and push shared logic into `libs/e2e` only when drift between the copies starts costing.
Agents run them only with the human's approval, per `agents/VERIFY.md` (§Launches need approval).

## The survival question

Every test must survive one question: would it fail if the behavior were wrong, or only if the code changed?
A test that only detects change is noise.
That includes a test that only locks today's call shape, export list, or wiring.
Delete it, or do not add it.

Before writing the assertion, apply a plausible semantic bug to the implementation in your head.
Examples: an inverted comparison, a dropped guard, a rejected cancel.
If the planned test would still pass, redesign it before writing it.
When the answer is non-obvious, record it in the change description or task notes.

## When tests are required

- Any behavior change to domain rules, repo SQL, settings validation, async coordination, or wire formats.
- Bug fixes: add the failing case, ideally before the fix.
- When a change invalidates an existing test, update the test in the same change.
  Tests are the executable spec; a stale test is worse than a missing one.
- Pure wiring — barrel exports, prop threading, route registration — needs no tests.

## Layers and what each owns

| Layer | Owns | Location |
| --- | --- | --- |
| TS unit | Domain rules, boundary semantics, state transitions, async coordination | Colocated `*.test.ts(x)` |
| Rust unit | Domain validation, serde wire contracts | `crates/koloda/tests/domain/<entity>_tests.rs` |
| Integration | Persistence constraints: FK, cascade, rollback, transactions, SQL semantics | `crates/koloda/tests/integration/<entity>_integration_tests.rs`, `libs/db-sqlite/src/lib/*.integration.test.ts` |
| E2e | User flows | `apps/web-e2e`, `apps/electron-e2e` |

- Every entity keeps at least one full-field roundtrip at the integration layer: write every column,
  read it back, compare field-by-field.
  This is the only check that catches SQL↔struct column-mapping drift — validators and unit tests never see it.
  Trimming CRUD permutations must never remove an entity's last roundtrip.
- Do not add a unit test that shadows a Playwright spec; the flow belongs to e2e.
- Rust file pairs follow `agents/RUST.md` (§Per-task notes, Entity CRUD).
  New files go under `tests/domain/` or `tests/integration/`
  and must be listed in `tests/domain/main.rs` or `tests/integration/main.rs`.

## One home per behavior

Each behavior has one home: the lowest unit layer that can see the failure.
That layer is a domain function, reducer, engine, or the equivalent.
Do not re-test the same rule through a higher door.
A reducer case re-checked via the store, a validator via the repo, or an engine race via React is a second door.
Add the higher door only when it owns behavior the lower test cannot observe.
Examples: an isolation or routing rule, or persistence-specific behavior in the repo.
If you add a second door, put one line of why above the test.
Use `// WHY: …` or a sentence in the `describe`.
The TS ↔ Rust twin rule is mirror coverage across languages.
It is not a license for three TypeScript homes.

## Write tests for

- Threshold rules: test at the limit and one past it.
- Zero semantics: zero meaning "no cap" or "no filter" is a product decision, not a degenerate case.
- Both sides of time boundaries, e.g. the learning-day rollover before and after the boundary hour.
- Error paths: assert the exact error code and set the triggering condition in the fixture.
- Async coordination: races, cancellation, close, idempotency.
- Wire formats: serde JSON shapes, persistence schema versions, legacy rows loading after migration.
- Scheduling math: pin concrete intervals and states for boundary ratings, not object shape.

Async tests must assert real interleavings.
Use gated promises (TS) or barriers (Rust) so the ordering under test is forced, not accidental.
A happy-path-only test of concurrent code protects nothing.

Do not order events with wall-clock time: no sleeps, no busy-waits such as `while (Date.now() === t)`.
Use fake timers for anything time-based and gated promises for ordering.
An intermittent failure is a bug.
Re-run the checks to get the task on, then fix the test, or record it in `tasks/DEFERRED.md` as `agents/TASKS.md`
(§Deferred work) says.

## The TS ↔ Rust twin rule

Mirrored domain logic (`docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`) must carry the same boundary tests on both sides.
A rule tested in only one implementation will regress in the other.
A boundary case of a rule both sides enforce goes in that rule's file under `crates/koloda/tests/cases/`.
A case of a repository operation both hosts implement goes under `crates/koloda/tests/repo-cases/`,
once the operation has an adapter on both hosts.
Vitest and `cargo test` both read them (`docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` (§Rule cases)).
A case those files do not hold keeps a hand-written twin.
When you add a boundary case in `libs/srs` or `libs/app`, add its twin in `crates/koloda`, and vice versa.

## Banned patterns

Do not write:

- Constructor, getter, setter, or `instanceof` tests.
  The language runtime is not under test.
- Serde batteries: per-field × (missing, extra, wrong-type, null) on plain DTOs.
  Write one table-driven test per DTO instead.
- Passthrough assertions: a function returning its input unchanged.
- Constants or defaults asserted to equal themselves.
Exception: a persisted default is a wire contract.
Pin it against a literal written in the test when stored rows or payloads depend on it
staying stable — do not "pin" it by importing and comparing the same constant.
- Full prompt-string equality.
  Use phrase presence plus negative guards; see `libs/ai/src/lib/prompts.test.ts`.
- Export and public-surface inventories.
  That includes `in` checks for method names, `Object.keys` of modules, and `typeof x === "function"` as the assertion.
- Counter tests, "starts at 0" checks, and getter round-trips.
  Exception: the atom or function owns non-obvious routing or isolation.
- Render-a-component-and-assert-it-rendered, or `toHaveProperty` presence loops.
- Self-fulfilling tests where the guard or orchestration logic lives inside the test itself.
- Mock-dominated tests: if the assertion re-observes what the mock fabricated, test the real unit or delete the test.

Bad (tests the language runtime):

```ts
it("sets name to AppError", () => {
  expect(new AppError("unknown").name).toBe("AppError");
});
```

Good (tests a decision the product made):

```rust
#[test]
fn null_total_limit_is_no_cap() {
    let limits = daily_limits(None, counted_limit(Some(10), true), counted_limit(Some(10), true), counted_limit(Some(10), true));
    let result = calculate_todays_review_totals(totals(5, 5, 5), limits);
    assert!(!result.meta.is_total_over_the_limit, "a null daily limit is no cap, not a hard zero");
}
```

## Delete when

When a change already edits a test file, or the code under test forces test updates, check that file.
Delete its tests that fail the survival question or match Banned patterns, in the same change.
Prefer deletion over skipping or weakening assertions.
If deletion is out of scope for that commit, report the test in the task notes or change description.
Never leave such a test unreported.
Do not expand the change into a whole-package or monorepo cleanup unless cleanup is the task.

## Coverage

Coverage percentage is not tracked and is not a goal.
Execution coverage cannot see assertion quality: a suite can be near-full coverage of tests that protect nothing.

Completeness comes from the write-tests-for checklist plus the twin rule:
enumerate the rule's thresholds and error codes, then confirm each has a test home.
After a change, verify every new branch and error path is exercised by a named test.

If you want a mechanical omission check, run coverage scoped to the files you
just touched as a one-off (`vitest run --coverage` filtered to those files).
Treat the result as a hint that a line was never executed — never as a number
to record, gate on, or raise.

## Repetition and tables

When a matrix is real — every enum value, every error code — write one table-driven test, not one test per cell.
If a file's tests differ only by a cosmetic input, collapse them.
Name test files after what they actually test: serde shape tests do not belong in `*_validation_tests.rs`.
A test's name must describe its assertion: if the body does not verify what the name claims, fix whichever is wrong.

When replacing existing tests with a table-driven version,
write the replacement and delete the replaced tests in the same change.
Deleting first leaves a coverage hole if the replacement stalls; keeping both recreates the per-cell noise banned above.
Coverage must never dip between two commits.

## Exemplars

Good suites demonstrate gated interleavings and tables.
Do not treat file length as a model to copy.

Match these files when the shape fits:

- `crates/koloda/tests/domain/reviews_totals_tests.rs` — boundary semantics for limit policy.
- `libs/assistant/src/lib/assistant-engine.test.ts` — gated-deferred interleavings for async coordination.
- `libs/assistant-react/src/lib/persistence/conversation-restore.test.ts` — wire-compat restore scenarios.
- `apps/electron/src/window-close-coordinator.test.ts` — state-machine race coverage.
- `libs/ai/src/lib/prompts.test.ts` — prose-prompt guards.
- `crates/koloda/tests/domain/reviews_validation_tests.rs` —
  a shared rule case table: a valid baseline patched per case, asserting per-field error codes.
- `libs/assistant-react/src/lib/state/assistant-conversation-store.test.ts` —
  typed it.each negative-case table with per-row setup hooks.
- `crates/koloda/tests/domain/cards_serde_tests.rs` — NAPI wire pins: exact JSON shape,
  null-vs-omitted keys, serde round-trip.
- `libs/app/src/lib/error-parity.test.ts` — parses Rust `error_codes` from source
  vs `ERROR_MESSAGES` keys (TS-only allow-list).

## Sync crates

The rules above apply unchanged; this section names the home of each sync behavior.
Harness mechanics (`common.rs`, clocks, fakes) are in each crate's README.

| Behavior | Home |
| --- | --- |
| Envelope bytes, codecs, HLC, field-group registry | `crates/koloda-sync-proto/tests/protocol/` |
| Device-side sync SQL: capture, apply, settle, heal, join | `crates/koloda/tests/integration/sync_*`, two replicas through `FakeSpace` |
| What the server stores and decides: push outcomes, quotas, GC, restore | `crates/koloda-server/tests/server/` |
| Device and server together: cycle, fork, bootstrap, recovery | `crates/koloda-sync/tests/engine/`, against the real server in process |
| What nobody thought of: random histories of three devices | `crates/koloda-sync/tests/engine/histories/`, ignored tests that the nightly run starts |

- Test a rule in the lowest suite that can see it.
  An engine test of a rule the server suite already pins is a second door (§One home per behavior).
- A random history finds a bug; it is not the test of the bug.
  Replay the failed seed with the command that the run prints, and find the cause.
  One replay that passes proves nothing, since ids are random: replay it eight times or more.
  Then write the smallest test that fails in the lowest suite that sees it, and fix the bug.
  A later green or skipped night does not clear a failed seed, since each night runs other histories.
- The histories run at night when sync code changed since the previous nightly run, and on Sundays.
  After a change to how devices sync, run a few hundred before landing (`crates/koloda-sync/README.md`).
- Time comes from the injected clocks and timers, never from real sleeps.
- `crates/koloda-sync-proto/fixtures/` changes only for an intended wire change;
  `crates/koloda-sync-proto/PROTOCOL.md` (§Schema versions) says when that needs a schema bump.

## Running

Agents run scoped commands for touched packages only.
A full `bun run test:libs` is not required to justify a unit change.

- A Plan item or a change: `bun run check:changed`.
  It runs oxlint, knip, `tsc -b`, `dprint check`, and the docs, i18n, and workspace-deps checks on the whole workspace.
  It adds machete, the host-types check, and clippy when Rust changed.
  Then it runs the tests of each project that owns a file changed since the merge base with `origin/main`.
  It skips dependents, the mobile bundle, and the tests of files outside every project.
  CI `checks` runs dependents and the bundle (`bun run check:affected`); the nightly run runs everything.
- A change to root config or dependencies touches no project: run `bun run check:push`.

- All TS lib tests: `bun run test:libs`.
- One TS lib: `bunx vitest run --config libs/<name>/vitest.config.mjs --configLoader runner [filter]`.
- Test files are type-checked by `bun run typecheck`, not by Vitest, which strips types.
  Each package with tests has a `tsconfig.spec.json` that its `tsconfig.json` references.
  A package that gains its first test copies a sibling's; `bun run check:workspace-deps` fails until it does.
  The test config references everything the package's `tsconfig.lib.json` or `tsconfig.app.json` references.
  Otherwise `tsc -b` skips the tests after a dependency's type change, and only a fresh build such as CI's catches it.
  Nx sync updates the package config's references but not the test config's; the same check fails when they differ.
- App unit tests: `bun run test:app-unit`.
  It runs `nx run @koloda/web:test-unit`, `nx run @koloda/electron:test:unit` (electron and electron-react),
  and `nx run @koloda/mobile:test` (Jest).
  The web app's plain `test` target runs Playwright, and the desktop's runs the unit tests, then Playwright.
  See `agents/VERIFY.md`.
- Rust: `cargo test -p koloda`.
  Domain vs persistence: `cargo test -p koloda --test domain` / `--test integration`.
  The integration harness is self-contained (in-memory SQLite); no external services.
- Sync crates: `cargo test -p koloda-sync-proto`, `-p koloda-server`, or `-p koloda-sync`.
  The engine tests run against `koloda` and `koloda-server`, so a change in either also runs `-p koloda-sync`.
- The four workspace crates (`koloda`, `koloda-sync-proto`, `koloda-server`, `koloda-sync`): `bun run test:rust`.
  The desktop addon is not among them: `nx run @koloda/electron:test-rust`.
  Nor is the mobile façade: `nx run @koloda/mobile:test-rust`. `bun run check:push` runs both.

### Runner constraints

Lib Vitest configs use `pool: "threads"` and `maxWorkers: 2`.
Every lib test target sets `cache: true`.
`nx.json` `parallel` is `8`, so `test:libs` runs at most eight of those projects at once.
CI's `libs` job sets `NX_PARALLEL=2`, which overrides it, so the runner's 4 vCPUs carry about four workers.
Its `components` job, for `srs-react` and `ui`, sets `NX_PARALLEL=1` and `VITEST_MAX_WORKERS=4` instead,
which overrides `maxWorkers`.

Timeouts catch hangs; they do not measure speed.
Every Vitest config sets `testTimeout` to 30 s when `CI` is set and 5 s otherwise.
The jsdom libs' setup files set Testing Library's `asyncUtilTimeout` to 10 s on CI and 1 s otherwise.
When a test times out only on CI, cut the runner's load or the test's cost.
Do not give that one test a longer timeout.
Nx plugin isolation stays on, its default; do not set `NX_ISOLATE_PLUGINS=false`.
It costs a worker per plugin on each Nx call, about 0.2–1.8s.
Without it, `@nx/vite/plugin` resolves the Vite configs in the Nx process while it builds the project graph,
and Vite sets `NODE_ENV=development` there.
Every task of that run inherits it: Vitest keeps it instead of `test`, and `vite build` ships React's development build.

Every lib except `ui`, `srs-react`, and `native-host` sets `isolate: false`, so its files share one worker's module
registry.
A file-level `vi.mock(...)` there rewrites that import for the whole worker.
The rewrite is not undone when the file finishes, and `vi.restoreAllMocks()` does not clear it.
Whichever file runs first decides the module.
Vitest runs slower files first when `results.json` has timings, and larger files first on a cold cache (CI).
So a warm local run can pass while CI fails.
`--maxWorkers=1` puts every file of a project on one worker, which makes the leak deterministic.
Process singletons leak across files the same way; reset them in the test that depends on them.

`ui`, `srs-react`, and `native-host` keep Vitest's default isolation.
In the first two, a file-level mock replaces a module that siblings import for real:

- `ui`: several files mock what siblings import for real.
  `query-error.test.tsx`, `error-message.test.tsx`, and `form-errors-display.test.tsx` mock `@lingui/react`;
  siblings need the real catalog text.
  `use-motion-settings.test.tsx` mocks `motion/react`, which `form-controls.test.tsx` renders through `Controls`.
  `link.test.tsx` also mocks `@tanstack/react-router`; no sibling imports it for real yet.
- `srs-react`: several files mock what siblings import for real.
  `optimize-algorithm.test.tsx` mocks `@koloda/core-react`, `delete-algorithm.test.tsx` mocks `@lingui/react`,
  and `deck-cards.test.tsx` mocks `cards-stack`, `cards-table`, and `add-card`, which have tests of their own.

Other `isolate: false` libs file-mock `@lingui/react` too and pass, because no sibling imports it for real.

Vitest config stays per package.
Do not introduce a shared Vitest defaults file.
The per-project differences are intentional, and setup files and `vi.restoreAllMocks()` habits differ too.

Under `isolate: false`, a module-level `vi.mock` of a package a sibling imports for real is a bug.
Fix it by removing or replacing the mock, not by flipping `isolate` alone.
Replacements already used:

- a real i18n catalog in `ui`
- real or injected `srs` in `srs-react`
- direct helper tests in `ai`
- a setup-file stub in `assistant-react`, installed before any test file imports the real module

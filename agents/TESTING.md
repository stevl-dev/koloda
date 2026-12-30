# Testing Guide for AI Agents

Unit and integration tests across `libs/`, `apps/`, and the Rust crates.
The Playwright suites have their own READMEs, and run only with approval (`agents/VERIFY.md` (§Launches need approval)).

## The survival question

A test must fail if the behavior is wrong, not only when the code changes.
Apply a plausible bug in your head (an inverted comparison, a dropped guard) before writing the assertion.
A bug fix starts with the failing case.
In a test file the change already edits, delete a test that fails this question; do not skip or weaken it.

## Layers and what each owns

Test files sit beside the TS code; Rust tests are under `crates/koloda/tests/domain/` and `tests/integration/`.

- Every entity keeps a full-field roundtrip at the integration layer: write every column, read it back, compare.
  Nothing else catches SQL↔struct column drift.
- Do not add a unit test that shadows a Playwright spec.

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

- A behavior change in domain rules, repo SQL, settings validation, async coordination, or wire formats.
  Pure wiring, such as exports, prop threading, or route registration, needs none.
- A threshold at the limit and one past it, both sides of a time boundary, and what zero means.
- Exact error codes, wire shapes, and legacy rows after a migration.
- Races and cancellation with forced interleavings: gated promises or barriers, never sleeps or wall-clock time.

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

## Sync crates

Harness mechanics (`common.rs`, clocks, fakes) are in each crate's README.
The home of each sync behavior:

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

- A change: `bun run check:changed`.
  It runs oxlint, knip, `tsc -b`, `dprint check`, and the docs, i18n, and workspace-deps checks on the whole workspace.
  It adds machete, the host-types and mobile-bindings checks, and clippy when Rust changed.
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
- Rust: `cargo nextest run -p koloda`.
  Domain vs persistence: `cargo nextest run -p koloda --test domain` / `--test integration`.
  Nextest runs each test in its own process, so SQLite's global locks do not slow them down.
  It runs no doctests.
  The integration harness is self-contained (in-memory SQLite); no external services.
- Sync crates: `cargo nextest run -p koloda-sync-proto`, `-p koloda-server`, or `-p koloda-sync`.
  The engine tests run against `koloda` and `koloda-server`, so a change in either also runs `-p koloda-sync`.
- The five crates under `crates/` (`koloda`, `koloda-host`, `koloda-sync-proto`, `koloda-server`, `koloda-sync`):
  `bun run test:rust`.
  The desktop addon is not among them: `nx run @koloda/electron:test-rust`.
  Nor is the mobile façade: `nx run @koloda/mobile:test-rust`. `bun run check:push` runs both.

### Runner constraints

Every lib except `ui`, `srs-react`, and `native-host` sets `isolate: false`, so its files share one module registry.
A file-level `vi.mock(...)` of a module a sibling imports for real is a bug there:
it rewrites the import for the whole worker, and `vi.restoreAllMocks()` does not clear it.
File order differs between a warm local run and CI, so it can pass here and fail there;
`--maxWorkers=1` makes the leak deterministic.
Fix it by removing or replacing the mock, not by flipping `isolate`.
Process singletons leak the same way; reset them in the test that depends on them.
In `ui` and `srs-react`, which keep isolation, several files mock what siblings import for real.

When a test times out only on CI, cut the runner's load or the test's cost; do not raise that test's timeout.
Do not set `NX_ISOLATE_PLUGINS=false`: Vite then leaks `NODE_ENV=development` into every task.
Vitest config stays per package.

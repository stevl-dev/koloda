# Faster CI

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/TESTING.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/MARKDOWN.md, agents/VERIFY.md, apps/mobile/README.md
Flow: remote

## Intent

Bring the branch wait, from push to the `checks` job finishing, from a median of 6.8 minutes to about 2.2.
Keep every check that gates `main` today, except for the three differences the human accepted under Open questions.

The material comes from the research report `tmp/faster-ci.md`, written at `164c328d` on 26 Dec 2026.
Git ignores that file, so this one restates what the work needs.
Drafting checked the report against the code at the same commit; its corrections are under Scope.
Line numbers are at `164c328d`.

Done when:

- a branch run that affects nearly every project finishes `checks` in under 3 minutes with warm caches;
- the same tests run as before, and the test counts under Scope still match or have grown;
- `checks` is still the job name the ruleset requires;
- the nightly run still covers the full phone bundle, the app's own SQLite settings, and each crate built by itself.

## Scope

In: `.github/workflows/ci.yml` and `nightly.yml`, `tools/check-affected.ts`, `tools/check-mobile-bindings.ts`,
the dev profile in the root `Cargo.toml`, the `db-sqlite` Vitest config, the phone's bundle target and Jest config,
and the guides that name any of these.

Out:

- `android.yml`, which runs only by hand.
- What `bun run check:changed` and `bun run check:push` run.
- Narrowing what "affected" means: 22 of 27 branch runs with an affected list still hit nearly every TS suite.
- Splitting the Rust job in two. After items 2 to 4 it should be no longer than the TS jobs.
- tsrs or TypeScript 7. tsrs 7.1.0 checked this repo in 2.9 s against 50 s for TypeScript 6, with no errors.
  It takes about 29 s off one job and needs `baseUrl`, `esModuleInterop: false`, and `ignoreDeprecations` gone from
  every tsconfig, and three files in `tools/` still need the API of `typescript` 6. A possible follow-up task.
- Vitest 5 with `vmThreads`, or `bun test` 1.5. `srs-react` took 28 s and 19 s that way.
  Vitest 5 failed two tests there on `instanceof Date`.
  Bun ignores the Vitest config, needs a stand-in for the Lingui macros, and failed two `ui` tests.
  A possible follow-up task.
- cargo-nextest. It gains about the same as item 3 and adds a tool.
- Expo's Rust transformer. No gain here: 142 s against 146 s.
- Larger paid runners. Not needed once the jobs are split.

### Baseline

Medians of 29 green branch runs, 19-26 Dec 2026.
The wait is the slower of the two parallel jobs plus about 15 s of queueing and gathering.

| Job | Step | Seconds |
| --- | --- | --- |
| `ts` | whole job | 387 |
| `ts` | lib tests (`srs-react` took 170 of 190 in one run) | 151 |
| `ts` | phone bundle | 98 |
| `ts` | phone Jest | 41 |
| `ts` | `tsc -b` | 31 |
| `ts` | i18n check | 14 |
| `ts` | desktop unit tests, web unit tests | 11, 8 |
| `ts` | knip, workspace-deps, lint, docs | 7 together |
| `rust` | whole job | 289 |
| `rust` | `check:mobile-bindings` | 119 |
| `rust` | crate tests | 87 |
| `rust` | `Swatinem/rust-cache` restore | 37 |
| `rust` | host types, clippy | 15, 10 |

Rust test counts with `cargo test --workspace`: 1,154 passed.
The large ones are 421 (`koloda` integration), 242 (`koloda` domain), 240 (`koloda-sync` engine), 161 (`koloda-server`).
TS counts: `srs-react` 389, `db-sqlite` 279, `ui` 82.

### Causes

Local timings are from a 4-core machine about 1.5 times slower than GitHub's runner.
Compare them with each other, not with the CI seconds above.

- The bindings generator compiles on every run.
  `bunx ubrn` runs `cargo run` inside `node_modules/uniffi-bindgen-react-native`.
  `rust-cache` keeps dependencies only, and `bun install` gives the package's sources new mtimes.
  `check:mobile-bindings` took 254 s in that state, and 5 s with the generator already built.
  Running the built binary directly from the repo root took 3 s and gave the committed bindings.
- `rust-cache` installs a second Rust toolchain.
  Its second workspace is that package, whose `rust-toolchain.toml` pins 1.97.1; the repo pins 1.98.1.
  That took 17 s in CI before the restore started.
- SQLite serializes the Rust tests.
  The `koloda` integration tests took 31 s on one thread and 30 s on four, but 10 s over four processes.
  `libsqlite3-sys` 0.31.0 builds SQLite with `SQLITE_ENABLE_MEMORY_MANAGEMENT`, and memory statistics are on by default.
  Both use global locks, and no crate in the workspace calls the functions they exist for.
  With both off, and then with SQLite also at `opt-level = 3`:
  - `koloda` integration went from 41 s to 12 s, then 7 s;
  - `koloda-sync` engine went from 37 s to 23 s, then 14-18 s.
- Each crate's tests are compiled by a separate cargo command, and features differ per `-p`.
  After touching every source file, seven builds took 84 s and one `cargo test --workspace --no-run` took 28 s.
- The phone bundle does release work on an empty Metro cache.
  `expo export --platform all` took 146 s with an empty cache and 84 s with a warm one.
  With `--no-bytecode --no-minify` it took 63 s and 7 s.
  The two variants do not share cache entries.
- The `ts` job is one serial chain.
  The repository is public, so standard runners cost nothing, and the free plan runs 20 jobs at once.
- `srs-react` runs two workers. With four it took 79 s instead of 114 s, still isolated, with all 389 tests passing.
- `db-sqlite` sets `fileParallelism: false`.
  With files in parallel on two workers it took 28 s instead of 42 s, with all 279 tests passing.
  Four workers gained nothing more: `repo-cases.integration.test.ts` alone takes about 20 s.
- Jest starts cold. The phone's tests took 55 s, and 22 s with a kept `cacheDirectory`.

### Corrections to the report

- The report says that editing the root `Cargo.toml` changes the Cargo cache's key. It does not.
  `rust-cache` v2 hashes the manifests of the workspace's members, the registry packages in `Cargo.lock`, toolchain files,
  and variables that start with `CARGO`, `CC`, `CFLAGS`, `CXX`, `CMAKE`, or `RUST`.
  The root manifest is virtual, so neither its profiles nor `LIBSQLITE3_FLAGS` reach the key.
  Item 2 changes the key by dropping a workspace, so items 2 and 3 must land together.
- The key also hashes every `rust-toolchain.toml` below the workspace root, `node_modules` included.
  So the key depends on whether `bun install` ran before the cache step. Item 2 removes that dependence.
- The report counts two `workspaces` lists to keep equal. There are three:
  the nightly's `sync-histories` job restores the same cache through `shared-key: rust`.
- Cargo stops at the first test binary that fails, so one command for all crates would hide later failures.
  Item 4 passes `--no-fail-fast`.
- `main`'s own run must build and bundle the way branches do, or it fills caches that branches cannot use.
  The report leaves that to the last item; item 1 does it first.

## Open questions

- [x] May branch tests link SQLite with two options off that the app ships with on? — yes; the nightly run keeps the
  app's settings.
- [x] May branches stop compiling the phone bundle to Hermes bytecode? — yes; the nightly run and `bun run check:push`
  keep the full bundle.
- [x] May CI build the crates' tests together, so that a crate that compiles only because another one enables a feature
  passes on the branch? — yes; the nightly run and `bun run check:push` still build each crate by itself.
- [x] Which flow? — `remote`, so that timings can be read before landing.
- [x] Should the under-3-minutes goal be measured with warm caches before landing? — yes; measured on 27 Dec 2026.
  A throwaway commit saved the Cargo, generator, and phone caches on this branch, and was then dropped.
  Two runs with those caches tested every project, with no test result from the Nx cache:
  - run 52087353784 took 206 s from push to `checks`, and went red on the test that item 8 fixes;
  - run 52089022281 took 161 s, green: `rust` 135 s, components 115 s, static 91 s, libs 82 s, phone 41 s.
- [x] Should more runs prove the timing goal and the changed nightly run before landing? — no; real runs will.
  The 206 s run had slower runners (`rust` 183 s, static 128 s); the failed test cost it no time.
  The changed `nightly.yml` has not run yet.
  After landing, read the wait from the first branch runs.
  Read the `rust` job of a TS-only branch too: item 4 compiles both addons' tests there, about 20 s by estimate,
  where Nx's cache used to skip them in 2.4 s.
  In the first nightly run, check that `rust` rebuilds SQLite without CI's flags and `sync-histories` passes without Bun.
  `tasks/DEFERRED.md` has both as handoffs.

## Plan

Reading the timings:

- This branch changes `ci.yml`, which is in the `FULL` pattern, so its runs test every project. That is the case to measure.
- Per-step times: `gh api repos/stevl-dev/koloda/actions/runs/<run id>/jobs`.
- Estimated job times with warm caches: `rust` 110 s, static 110 s, components 100 s, libs 90-100 s, phone 85-120 s.
- If one job stands out, move work between groups before reaching for new tools.

- [x] 1. Run every project through check:affected when there is no base
  Goal: Make CI use one command per track on every run, so that `main` fills the caches branches read.
  In `tools/check-affected.ts`, treat a missing or empty `<base>` as "every project is affected".
  Move the choice of steps into an exported function of the track and the affected projects, so it can be tested.
  In `ci.yml`, replace the two `if [[ -n "$BASE" ]]` branches with `bun run check:affected <track> "$BASE"`.
  Update the usage line, the file comment, and the `ci.yml` comments that say `main` runs the full tracks.
  Constraints: Leave `check:ts`, `check:rust-push`, and `nightly.yml` alone.
  Keep the docs-only path in both jobs.
  The steps for every project must cover what `check:ts` and `check:rust-push` run today, though the order differs.
  Done when: a new `tools/check-affected.test.ts` pins the steps of both tracks for every project and for none,
  and a push runs both jobs green with no base.
  Commit: Run CI's full tracks through check:affected
  Depends on: none

- [x] 2. Keep the built bindings generator in CI
  Goal: Stop compiling `uniffi-bindgen-react-native` in the `rust` jobs.
  Cache the one file `node_modules/uniffi-bindgen-react-native/target/debug/uniffi-bindgen-react-native`.
  Restore it after `bun install`, and save it only on `main` when the key missed.
  Key it on the runner's OS and architecture and the hashes of the package's `package.json` and the root
  `rust-toolchain.toml`.
  Let `tools/check-mobile-bindings.ts` run the generator that an environment variable names, which only CI sets.
  When the variable is unset or the file is missing, it runs `bunx ubrn` as today.
  Then drop the `node_modules/uniffi-bindgen-react-native` entry from `rust-cache`'s `workspaces` in all three places:
  `ci.yml`'s `rust`, and `nightly.yml`'s `rust` and `sync-histories`.
  In both `rust` jobs, move Cache Cargo before Install.
  In `sync-histories`, remove the Bun setup and Install, which were there only for the cache key.
  Constraints: Call the binary itself, from the repo root: `cargo run` would rebuild a restored copy because of the mtimes.
  The three jobs must compute one Cargo cache key: same `workspaces`, and no `node_modules` when the cache step runs.
  The nightly `rust` job restores the generator too and never saves it.
  Leave `android.yml` alone. Update the comments that explain the second workspace and the step order.
  Done when: `bun run check:mobile-bindings` passes with the variable set, unset, and naming a missing file;
  it fails when a committed binding is edited;
  and the `rust` job's log shows no install of Rust 1.97.1.
  Commit: Keep the phone bindings generator between CI runs
  Depends on: none

- [x] 3. Let the Rust tests run in parallel
  Goal: Remove the in-process SQLite contention from CI's Rust tests.
  In `ci.yml`, set this on the whole `rust` job, so that every cargo command in it shares one SQLite build:
  `LIBSQLITE3_FLAGS: "-USQLITE_ENABLE_MEMORY_MANAGEMENT -DSQLITE_DEFAULT_MEMSTATUS=0"`.
  In the root `Cargo.toml`, add `[profile.dev.package.libsqlite3-sys]` with `opt-level = 3`.
  Constraints: Do not put the flags in `.cargo/config.toml` or in an Nx target; app builds would pick them up.
  Do not set them in `nightly.yml`. That run rebuilds SQLite over the restored cache, which costs it a minute or two.
  Say in a `ci.yml` comment that the Cargo cache's key covers neither the flags nor the root `Cargo.toml`:
  a later change to either needs a new `prefix-key` in the same three jobs as item 2.
  The profile applies to every local dev build too, which recompiles SQLite once.
  Done when: with the flags set, `cargo test -p koloda` reports at least 421 integration tests passing in under half the
  time it takes on `main`; and without them, the crate's tests still pass.
  Commit: Stop SQLite locks from serializing the Rust tests on CI
  Depends on: 2

- [x] 4. Build the affected crates' tests with one cargo command
  Goal: In `tools/check-affected.ts`, replace the `rust` track's Nx test commands with one
  `cargo test --no-fail-fast -p <crate> -p <crate> …` over the affected crates.
  It includes `koloda-electron` when `@koloda/electron` is affected, and `koloda-mobile` when `@koloda/mobile` is.
  Set `CARGO_TARGET_DIR=dist/target/koloda`, as the Nx targets do.
  Constraints: `testCommands` in `tools/check-changed.ts` is shared with `bun run check:changed`; leave its behavior alone.
  `runSteps` there runs only Bun, so it needs a way to run cargo with that variable.
  Leave `check:rust-push` alone, so the nightly run still builds each crate by itself.
  No affected crate means no cargo command; a bare `cargo test` would run the whole workspace.
  Done when: unit tests pin the command for some crates, for both addons, for every project, and for none;
  and the `rust` job's log shows at least 1,154 tests passing on a run without a base.
  Commit: Build the affected crates' tests together on CI
  Depends on: 1

- [x] 5. Run the db-sqlite test files in parallel
  Goal: Remove `fileParallelism: false` from `libs/db-sqlite/vitest.config.mjs`, so its `maxWorkers: 2` takes effect.
  Remove the sentence that states the setting from `agents/TESTING.md` (§Runner constraints).
  Constraints: Keep `isolate: false`.
  Each test opens its own named database, and each worker has its own `fake-indexeddb`.
  If a file depends on another, fix the test instead of restoring the setting.
  Done when: the suite passes five times in a row, uncached, with 279 tests or more.
  Commit: Run the db-sqlite test files in parallel
  Depends on: none

- [x] 6. Give CI a light phone bundle
  Goal: Add a cached Nx target `bundle-check` beside `bundle` in `apps/mobile/project.json`.
  It runs `expo export --platform all --no-bytecode --no-minify` into `dist/bundle-check`, its declared output.
  Use it instead of `bundle` in `tools/check-affected.ts`.
  In `ci.yml`, keep Metro's cache between runs: `metro-cache` under the system temp directory, about 80 MB.
  Keep Jest's too, through a fixed `cacheDirectory` in the phone's Jest config.
  Restore both on branches and save them on `main`.
  Key them on the hash of `bun.lock` and then the run id, with a prefix restore up to the hash.
  Constraints: Metro never prunes its cache, so the `bun.lock` hash is what starts it afresh.
  The repository's Actions caches were at 10.3 GB on 27 Dec 2026, over GitHub's 10 GB limit, and 6.9 GB of that is 55
  copies of `nx-ts`. New copies push out the least recently used ones, so keep these two small.
  Keep `bundle` as it is for `check:ts`, `check:push`, and the nightly run.
  Update `apps/mobile/README.md`, which says CI runs `bundle`.
  Done when: a second run of `bundle-check` with the Nx cache skipped is much faster than the first;
  and a temporary import of `node:fs` in phone code fails it.
  Commit: Bundle the phone app without bytecode on CI
  Depends on: 1

- [x] 7. Split the TypeScript job
  Goal: Replace the `ts` job with four parallel jobs, each running one group of `check:affected`:
  - static: format, lint, knip, `tsc -b`, workspace-deps, docs, i18n, and the desktop and web unit tests;
  - components: `srs-react` and `ui`, with `NX_PARALLEL=1` and `VITEST_MAX_WORKERS=4`;
  - libs: every other lib, with `NX_PARALLEL=2`;
  - phone: Jest and the light bundle.

  `check:affected` takes the group where it takes `ts` today. `rust` stays as it is.
  `checks` needs all five jobs and is green only when all of them succeeded.
  Move the setup steps the jobs share, with the `FULL` pattern, into a composite action under `.github/actions/`.
  Extend `FULL` to cover that directory.
  Constraints: Keep the job name `checks`.
  Define libs as "every lib but the components", so that a new lib cannot fall between groups.
  `VITEST_MAX_WORKERS` overrides a config's `maxWorkers` in the installed Vitest 4.1.9; set it on the components job only.
  Only static needs the Rust toolchain, for `rustfmt`, and the dprint cache.
  Only phone needs the Metro and Jest caches.
  Each job has its own Nx cache key, since two jobs that save one key would drop the second.
  On a docs-only change, static runs format and docs, and the other jobs run nothing and succeed.
  Update what names the `ts` job: the comments in `ci.yml`, `nightly.yml`, and `tools/land.ts`,
  `agents/TASKS.md` (§Done), and `agents/TESTING.md` (§Runner constraints).
  Done when: unit tests show that every test project is in exactly one group, a made-up new lib included;
  `checks` is green on the pushed tip;
  and the TS test counts across the jobs are at least the baseline's.
  Commit: Split the TypeScript checks into parallel jobs
  Depends on: 1, 6

- [x] 8. Fix the sync test that item 3 made flaky
  Goal: Make `an_edit_made_while_detached_loses_to_a_newer_one_made_elsewhere` in `crates/koloda-sync/tests/engine/`
  independent of the millisecond its two renames fall in.
  With `main`'s SQLite build it failed 0 of 175 runs, with item 3's 40 of 425, and once on CI.
  Constraints: Test code only; use `set_clock_ahead`, as `27f27943` did for the same race.
  Done when: the test passes in several hundred runs with item 3's flags, and repeated runs of the other suites pass.
  Commit: Fix a sync test that fails within one millisecond
  Depends on: 3

## Outcome

Five parallel jobs now check a branch, and with warm caches a run that tests every project takes about three minutes,
against a median of 6.8 before.

- Every CI run goes through `bun run check:affected`, one group per job:
  `rust`, `static`, `components`, `libs`, and `phone`.
  Without a base every project counts as affected, so `main` fills the caches that branches read.
  `checks` needs all five jobs and is still the job the ruleset requires.
  The jobs share their setup through `.github/actions/`.
- The `rust` job keeps the built bindings generator, builds SQLite without its global locks,
  and builds the affected crates' tests with one cargo command.
- Every dev build compiles SQLite optimized, so each machine recompiles it once.
- The `phone` job bundles without bytecode and minifying (`bundle-check`) and keeps Metro's and Jest's caches.
- The `db-sqlite` test files run in parallel.
- A sync test that the faster SQLite made flaky now sets its clock (item 8).
- The nightly run keeps its commands, so it still covers the three differences accepted under Open questions.
  It restores the same Cargo cache and the generator, and `sync-histories` no longer installs Bun.

The goal of under 3 minutes held in one of the two warm runs: 161 s and 206 s (question 5).
Neither reached the 2.2 minutes of Intent.
Two checks wait for real runs and are in `tasks/DEFERRED.md`: the wait on the next branches, and the first nightly run.

Checks: CI run 52089022281 on `1ceb9797` was green, with 1,154 Rust tests passing, as in the baseline.
On the real Nx graph, all 13 lib suites, the app unit suites, and the 7 crates each run in exactly one job.
The steps of `bun run check:changed` passed on `1ceb9797`.
Of those, clippy, `db-sqlite`, and the phone's Jest tests came from Nx's cache.
After it, only `agents/TASKS.md` and files under `tasks/` changed.

Spec: none — CI, checks, and test settings only; no user-visible behavior changed
Review: nit 2 (item 4: on a TS-only branch the `rust` job compiles both addons' tests, which Nx's cache used to skip, left for real timings; Open questions: `agents/TASKS.md` §Done named one of the three differences from `check:push`, fixed); out of scope 2 (`apps/mobile/jest.config.js` still says CI runs Jest beside the Rust checks; TESTING §Runner constraints counts twelve lib test targets, and there are 13)
Change rounds: 1

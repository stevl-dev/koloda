# Faster CI

Status: draft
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
- [ ] Should the under-3-minutes goal be measured with warm caches before landing? — open.
  Caches save only on `main`, so this branch's runs start cold.
  Suggested: yes, with a throwaway commit that also saves caches on this branch, pushed twice and dropped before Archive.
  Otherwise the first task branch after landing shows it, and Outcome cannot record it.

## Plan

## Outcome

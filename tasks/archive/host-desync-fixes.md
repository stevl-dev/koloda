# Host desync audit fixes, second round

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda/tests/repo-cases/README.md, libs/db-sqlite/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/specs/INTERFACE-SETTINGS.md, docs/specs/CARDS.md, docs/specs/ENTRIES.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle every finding of the second host desync audit (`host-desync`, HDS) as one task.

- The audit covered where the three persistence owners disagree: web (`@koloda/db-sqlite`), desktop (`koloda` through
  NAPI), and the phone (`koloda` through UniFFI).
  The first host desync audit is `tasks/archive/host-desync-audit.md` (HD1–HD7).
- The report (`host-desync` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
- `mobile-rust-host-commands-audit` fixed the `TS-RUST-DOMAIN-MIRRORING.md:18` part of HDS-5; it is listed below.
- Findings of other audits in that round that are the same defect are taken here too, so the later tasks for those
  areas skip them as fixed here: `learning-settings` LSET-2 (= HDS-1).
- Deferred entry F3 (`libs/db-sqlite`, "web keeps a second implementation of every repo", Source:
  `tasks/archive/host-persistence-architecture.md`, finding F3) is the known root of the web-against-native findings.
  The report cites it and does not raise it again; it stays deferred.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a settings patch on desktop and the phone reads, merges, and writes in one transaction, so a sync pull cannot land
  between them;
- the phone shows an error screen when it cannot open or migrate its database, instead of crashing at the root;
- web bulk delete and bulk reset work on any selection size;
- web no longer reads a NULL card scheduling column as 0, and the trap comments point at the real twins;
- bulk delete and bulk reset are pinned by shared repo cases on both hosts;
- the persistence docs and First Setup's starter content name the phone.

Triage checked each finding again at `ac6d759b`, where this task branches.
Since `5137e7bb`, the entries rename moved web `deleteCards` to `deleteEntries` (`libs/db-sqlite/src/lib/entries.ts`)
and native `delete_cards` to `delete_entries`; the Rust test comment HDS-7 cites is gone.
Line numbers below are at `ac6d759b`.

The human decided at triage: on a database it cannot open or migrate, the phone shows an error screen and never offers
to clear data (as desktop refuses to start); HDS-8 is fixed here.

The report's verdict: host parity is in good shape at the schema level.
One SQL series and a schema inventory are checked on both engines, repo cases run on both hosts, and desktop and the
phone share one command list.
The desync left is in behavior around the repos: a non-atomic native settings patch, an unhandled phone open failure,
two web-only differences, docs that describe two hosts, stale twin pointers, and two shared writes without repo cases.

## Scope

In: every finding below.
Out: the time zone question the report could not cover (whether `chrono::Local` resolves the device zone on Android
and iOS, `crates/koloda/src/domain/learning_day.rs:43`); it is not a finding.

### Risk

- HDS-1. Risk, Should-fix: the native settings patch reads and writes under two separate lock holds, so a sync pull
  between them is overwritten and pushed back.
  Decision: fixed by item 1. LSET-2 is the same defect.
  - `crates/koloda/src/repo/settings.rs:230-241`: `patch_settings` calls `get_settings` (`db.with_conn`), merges in
    memory, then `set_settings`, which opens its own `db.with_transaction` (`:97-112`).
  - Sync apply runs on the host's sync worker over the same `Database` and writes the learning row directly
    (`crates/koloda/src/repo/sync/apply.rs`), so it can commit between the two holds.
    `write_settings` (`:141-166`) then compares the stale merged value with the freshly applied row and captures the
    difference as a local change, which is pushed back and reverts the other device's edit.
  - The web twin reads, merges, and writes in one transaction (`libs/db-sqlite/src/lib/settings.ts:46-56`), and its
    WHY says "Desktop serializes on its worker", which is false: sync runs on another worker.
  - LSET-2 adds: latent for learning today, since no production caller patches the `learning` row
    (`git grep -n "patchSettings\|patch_settings\|patchSettingsMutation" -- libs apps ':!*.test.*' ':!*e2e*'` finds
    only interface and AI callers); the Rust integration tests patch it.
  - Introduced by `2225640b` (learning writes captured per key).
- HDS-2. Risk, Should-fix: the phone has no handled screen when `koloda.db` fails to open or migrate; it throws during
  the root render.
  Decision: fixed by item 2, with an error screen and no Clear data (the human).
  - `apps/mobile/src/app/_layout.tsx:67` calls `useState(openFacade)` in `RootLayout`, outside `Boot`;
    `apps/mobile/src/host/open-facade.ts:11-17` rethrows the `KolodaMobile` constructor's error, which runs
    `Database::init` and the migrations and fails on a changed, missing, or out-of-order one.
  - `apps/mobile/src/components/boot.tsx:83` renders `mobile.boot.error` ("The app could not open its database.")
    only for its own seed-and-settings query; `grep -rn ErrorBoundary apps/mobile/src` finds nothing.
  - Desktop shows a dialog and exits (`apps/electron/src/main.ts`); web shows Incompatible with Clear data.
  - Introduced by `1ad31ecd` (the phone's first call into `koloda`).
- HDS-3. Risk, Later: web bulk delete and bulk reset bind every selected id in one statement; native splits its work.
  Decision: fixed by item 3.
  - `libs/db-sqlite/src/lib/entries.ts:184-188` (`deleteEntries`) and `libs/db-sqlite/src/lib/cards.ts:73-84`
    (`resetCardsProgress`) build `IN (${placeholders(n)})` over the whole selection.
  - Native writes in cohorts of 1,000 (`crates/koloda/src/repo/entries.rs:431`, `crates/koloda/src/repo/cards.rs:167`).
  - Effect: a selection above SQLite's host-parameter limit (32,766 by default; unconfirmed for the wa-sqlite build)
    fails on web only.
  - Introduced by `4d17aabd` (bulk delete) and `dfa97bf7` (bulk reset).

### Spec violation

- HDS-4. Spec violation, Later: First Setup's starter content lists Web and Desktop, not the phone.
  Decision: fixed by item 6.
  - `docs/specs/INTERFACE-SETTINGS.md:167-170` lists the starter content per platform for Web and Desktop only;
    §Mobile App (`:216`) says only that it is in the device language.
  - The phone seeds desktop's starter content, one algorithm and one template with no decks
    (`apps/mobile/src/host/setup.ts`, `starterContent` from `@koloda/native-host`).
- HDS-5. Spec violation, Later: the persistence docs still describe two hosts.
  Decision: the `TS-RUST-DOMAIN-MIRRORING.md:18` part is skipped, fixed in `mobile-rust-host-commands-audit`; the
  `agents/DB.md` part is fixed by item 2.
  - `agents/DB.md:14-15`: on a migration mismatch "desktop refuses to start, and web offers to clear the database",
    with no phone; `:16`: "Rust core owns the desktop connection".

### Improvement

- HDS-6. Improvement, Later: web still reads NULL card scheduling columns as 0, after native deliberately dropped that
  read.
  Decision: fixed by item 4: drop it on web, as native did.
  - `libs/db-sqlite/src/lib/parse-rows.ts:17-27`, `:36-37` maps NULL to 0 for the `ZERO_KEYS` columns;
    `libs/db-sqlite/src/lib/cards.integration.test.ts:93` pins "reads a legacy NULL stability and difficulty as 0".
  - Native reads those columns as numbers and fails on NULL (`crates/koloda/src/repo/cards.rs`); its coercion was
    deleted in `0ed82745` because no writer stores NULL and the 2026-09-09 baseline wiped every local database.
  - Only card columns are nullable (`crates/koloda/src/migrations/V1__*.sql:40-43`); the review columns of the same
    names are `NOT NULL` (`:65-72`), so the branch does work for cards alone.
  - The comment at `parse-rows.ts:9-11` claims "desktop loads NULL as 0.0 the same way".
- HDS-7. Improvement, Later: trap comments point at twins that no longer exist.
  Decision: fixed by item 4. The Rust test comment it also named is already gone.
  - `libs/db-sqlite/src/lib/parse-rows.ts:8` and `libs/app/src/lib/db.ts:15` name "the desktop renderer reviver
    (apps/electron-react ipc)"; the reviver is `fromWire` in `libs/native-host/src/lib/wire.ts`, which desktop and
    the phone both use.
- HDS-8. Improvement, Later: bulk delete and bulk reset are on both hosts but have no repo-case adapter.
  Decision: fixed by item 5 (the human).
  - `crates/koloda/tests/repo-cases/entries.json` covers `addEntry`, `updateEntry`, `updateEntriesTags`, `getTags`,
    and `cards.json` covers `getCards`; neither file nor either adapter
    (`libs/db-sqlite/src/lib/repo-cases.integration.test.ts`,
    `crates/koloda/tests/integration/repo_cases_integration_tests.rs`) has `deleteEntries` or `resetCardsProgress`.
  - Parity rests on hand-written twins: web `entries.integration.test.ts:266` and `cards.integration.test.ts:149`;
    Rust `entries_integration_tests.rs:391` and `cards_integration_tests.rs:138`.

### Resolved deferred entries

None.

## Open questions

- [x] Item 1 has no test that forces a sync pull between the read and the write: once both share one transaction,
  there is no seam left to interleave at, and adding one only for a test is a future-proof hook
  (`agents/CODE-STYLE.md`, Change Discipline). Accept the structural fix without a race test? — yes (the human).

## Plan

- [x] 1. Patch settings in one transaction on desktop and the phone (HDS-1, LSET-2)
  Goal: in `crates/koloda/src/repo/settings.rs`, `patch_settings` reads the stored row, merges the patch, and writes
  inside one `db.with_transaction`, through the same body `set_settings` runs (the AI profile guard, then
  `write_settings`); then reads the result back as `set_settings` does.
  Merge onto the normalized document, as today.
  In `libs/db-sqlite/src/lib/settings.ts`, replace "Desktop serializes on its worker" with the twin's real reason.
  Tests: the existing settings and `settings_sync_integration_tests.rs` cases stay green; see Open questions.
  Constraints: no change to the merge contract (RFC 7386) or to what a write captures.
  Done when: `cargo test -p koloda` and `bun run check:changed` pass.
  Commit: Patch settings in one transaction on the native hosts (body: `Escapes: 2225640b`)
  Depends on: none

- [x] 2. Show an error screen when the phone cannot open its database (HDS-2, HDS-5 in part)
  Goal: `RootLayout` (`apps/mobile/src/app/_layout.tsx`) catches an `openFacade` failure and renders an error screen
  in place of the app: `mobile.boot.error` with the formatted error (`formatAppError`) under it, and nothing that
  clears data.
  The screen needs no façade, queries, or theme state that the failure leaves unset.
  In `agents/DB.md` (§One SQL series), name the phone: native hosts own their connection through `koloda`, and on a
  migration mismatch the phone shows the error and stops, as desktop does.
  Tests: rendering the root layout with `openFacade` throwing shows the message and the error, and no screen of the
  app.
  Done when: `nx run @koloda/mobile:test` and `bun run check:changed` pass.
  Commit: Show an error screen when the phone cannot open its database (body: `Escapes: 1ad31ecd`)
  Depends on: none

- [x] 3. Split web bulk delete and reset into bounded statements (HDS-3)
  Goal: `deleteEntries` (`libs/db-sqlite/src/lib/entries.ts`) and `resetCardsProgress`
  (`libs/db-sqlite/src/lib/cards.ts`) bind at most 1,000 ids per statement, inside their existing transaction, as
  native writes in cohorts of 1,000.
  Tests: first a case with more ids than SQLite's parameter limit that fails before the change (confirming the limit
  in the wa-sqlite build), then passes; keep it under the 30 s CI timeout.
  If the limit cannot be reached within that time, test the split at 1,001 ids and record the unconfirmed limit.
  Done when: `bunx vitest run --config libs/db-sqlite/vitest.config.mjs --configLoader runner` and
  `bun run check:changed` pass.
  Found while implementing: the wa-sqlite build has the limit; 33,000 ids failed both operations with `db.update`
  before the change.
  Commit: Split web bulk delete and reset into bounded statements (body: `Escapes: 4d17aabd, dfa97bf7`)
  Depends on: none

- [x] 4. Drop the web NULL-to-0 card read and repoint the reviver comments (HDS-6, HDS-7)
  Goal: remove `ZERO_KEYS` and its NULL→0 branch from `libs/db-sqlite/src/lib/parse-rows.ts`, with its WHY, and the
  test "reads a legacy NULL stability and difficulty as 0" (`cards.integration.test.ts:93`).
  Check that `state` reads stay correct without it (cards, reviews, and conversations).
  Point the INVARIANT comments at `parse-rows.ts:8` and `libs/app/src/lib/db.ts:15` at `fromWire` in
  `libs/native-host/src/lib/wire.ts`.
  Done when: the `db-sqlite` tests and `bun run check:changed` pass.
  Commit: Drop the web NULL-to-0 card read, as native did (body: `Escapes: 0ed82745`)
  Depends on: none

- [x] 5. Pin bulk delete and reset with shared repo cases (HDS-8)
  Goal: add `deleteEntries` and `resetCardsProgress` adapters to both repo-case runners
  (`libs/db-sqlite/src/lib/repo-cases.integration.test.ts`,
  `crates/koloda/tests/integration/repo_cases_integration_tests.rs`); each returns, after the write, what the cases
  check (the entries, cards, and reviews left, and the reset cards' progress), as `deleteDeck`'s adapters do.
  Move the hand-written twin cases into `crates/koloda/tests/repo-cases/entries.json` and `cards.json`, and delete
  the twins (`entries.integration.test.ts:266`, `cards.integration.test.ts:149`, `entries_integration_tests.rs:391`,
  `cards_integration_tests.rs:138`) in the same change (`agents/TESTING.md`, Repetition and tables).
  Done when: `cargo test -p koloda`, the `db-sqlite` tests, and `bun run check:changed` pass.
  Commit: Pin bulk delete and reset with shared repo cases
  Depends on: 3

- [x] 6. Name the phone's starter content in First Setup (HDS-4)
  Goal: add a Mobile line to the starter content list in `docs/specs/INTERFACE-SETTINGS.md` (§First Setup): one
  algorithm and one template, and no decks; regenerate the help corpus (`bun run gen:help`).
  Constraints: docs only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Name the phone's starter content in First Setup
  Depends on: none

## Outcome

Every finding of the audit is fixed here, or in part earlier: HDS-5's TS-RUST-DOMAIN-MIRRORING line was fixed in
`mobile-rust-host-commands-audit`, and HDS-7's Rust test comment was already gone. LSET-2 from the
`learning-settings` audit is HDS-1 and is fixed here.

- Desktop and the phone patch settings in one transaction, so a sync pull can no longer land between the read and the
  write and be pushed back as a local change.
- The phone shows its database error, with the reason, in place of the app when it cannot open or migrate; nothing
  there clears data. `agents/DB.md` names the phone.
- Web bulk delete and reset bind 1,000 ids per statement; before, 33,000 ids failed both with `db.update`.
- Web reads a NULL card scheduling column as null, as native does; the reviver comments point at `fromWire`.
- Bulk delete and reset are pinned by shared repo cases on both runners, in place of four hand-written twins.
- INTERFACE-SETTINGS (§First Setup) names the phone's starter content.

Not run on a device: the phone's error screen needs a database that fails to migrate.
Left for later: the time zone question this audit could not cover, as a handoff in `tasks/DEFERRED.md`.

Spec: docs/specs/INTERFACE-SETTINGS.md
Review: not run
Change rounds: 0

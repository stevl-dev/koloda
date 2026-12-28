# Phone host and leftover core and sync fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/RUST.md, agents/VERIFY.md, agents/MARKDOWN.md, agents/FUNCTIONAL-SPECIFICATIONS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/specs/CARDS.md, docs/specs/ENTRIES.md, docs/specs/AI-PROVIDERS.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync/README.md, crates/koloda-sync-proto/PROTOCOL.md (§Behind its own record: rollback and copies, §Cohorts, §Backfill, §Server restore, §Rejected designs)
Flow: local

## Intent

Settle the eight findings that the tasks for the audits of 23 and 24 December 2026 left out.

- HOST-2 to HOST-5 come from `tmp/audits/phone-host.md`, CORE-2 from `tmp/audits/koloda-core.md`,
  SRS-3 from `tmp/audits/srs.md`, and REPO-15 and REPO-16 from `tmp/audits/sync-repo.md`.
  They were audited at `3d155595`.
- Triage read the cited code again at `03d5b882a`, where this task branches. All eight still apply.
- Triage only read code. No test, type check, or app ran.
  The audits reproduced CORE-2, SRS-3, and REPO-15 with failing tests; the other five come from reading.
- Line numbers below are at `03d5b882a`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the reports.

Done when:

- a write that is cut off no longer resets the phone's own preferences;
- a reinstalled phone app starts with no secrets of the deleted one;
- Add, Replace, and an accepted restore do not run the phone's boot work again;
- a half-typed new card survives the system closing the app;
- a preset with a huge weight, or with weights pasted with a byte order mark, saves and works on desktop and the phone;
- a bulk reset of 1,000 tagged cards works while the first upload runs;
- a file notices another copy's pushes to a restored server.

## Scope

In: every finding below.
Out:

- drafts of the phone's edit form, and of the desktop and web dialogs;
- secrets that a desktop system keeps after the app is uninstalled;
- the other bulk writes that run during the first upload.
  By reading, they add at most four envelopes per card or entry, so a thousand stay under the cap of 5,000.

### Later

- HOST-2. Risk, Later: a write that is cut off or overlaps another can reset the phone's own preferences.
  Decision: fixed by item 1.
  - `apps/mobile/src/host/preferences.ts:17-20` rewrites `preferences.json` in place and does not wait for the write
    before it. A file that does not parse starts empty at the next launch (`:12-16`).
  - In the installed `expo-file-system` 58.0.13, `write` empties the file first.
    On Android it runs on a thread pool, so two writes can overlap; on iOS it uses `atomically: false`.
  - "Download images" is then back to its default, so images may use mobile data for a user who turned that off.
    The last used AI profile and model are forgotten.
- HOST-3. Risk, Later: secrets can stay on the device after their profile or the app is gone.
  Decision: fixed by item 2 for a deleted app, and skipped for a removed profile, per question 2.
  - iOS keeps an app's Keychain items when the app is deleted (`modules/koloda-secrets/ios/KeychainVault.swift`).
    API keys and the space's token stay, under names that hold ids of the deleted database, so nothing reads or
    removes them.
  - `crates/koloda/src/repo/ai.rs:381-383` removes a profile from the settings first and its secrets second.
    An app killed in between leaves the secrets, on every host. The order is deliberate, as its comment says.
- HOST-4. Improvement, Later: the phone's boot work runs again after Add, Replace, or an accepted restore.
  Decision: fixed by item 3.
  - `accept-restore.tsx:22` and `import-choice.tsx:31` in `apps/mobile/src/components` invalidate every query.
    The boot query has `staleTime: Infinity` (`boot.tsx:62`), which does not hold a query back then.
    `apps/mobile/src/host/start-sync.ts:14-19` says so, and uses `"static"`.
  - The second run seeds nothing, but makes a second AI runtime, so an assistant run under way no longer refreshes the
    screens when it saves a setting. If the second run fails, the start error replaces the whole app (`boot.tsx:83`).
- HOST-5. Product decision, Later: a half-typed card is lost when the system closes the phone app in the background.
  Decision: fixed by item 4, per question 1.
  - The form's text is only in memory (`apps/mobile/src/components/add-card.tsx`, `card-form.tsx`).
  - CARDS.md (§Mobile App) covers only the user going back, which discards the draft without asking.
- CORE-2. Risk, Later: a weight past f32 saves with a new preset, and then nothing can use it.
  Decision: fixed by item 5.
  - `parse_weights` (`crates/koloda/src/domain/optimizer.rs:352`) reads each weight as f32, while validation
    (`algorithms_fsrs.rs:83`) and TypeScript read f64.
    `1e39` is valid, but infinite in f32, and the FSRS crate refuses it.
  - Adding such a preset works. Changing a preset's weights to it, moving a deck to it, and deleting another preset with
    it as the successor fail with `algorithms.optimizer.failed`. TypeScript clips the weight to its bounds.
- SRS-3. Improvement, Later: weights are trimmed by Rust's whitespace, not JavaScript's.
  Decision: fixed by item 5.
  - `algorithms_fsrs.rs:83` and `optimizer.rs:355` in `crates/koloda/src/domain` use `str::trim`, and
    `libs/srs/src/lib/algorithms-fsrs.ts` uses `String.trim`.
    Weights pasted with a byte order mark pass the form, and Rust refuses them.
  - `trim_js_whitespace` (`crates/koloda/src/domain/common.rs:13`) already does this for titles, notes, and values.
- REPO-15. Risk, Later: a bulk reset of tagged cards fails while the first upload still runs.
  Decision: fixed by item 6.
  - `RESET_COHORT_CARDS` (`crates/koloda/src/repo/cards.rs:168`) allows 1,000 cards per cohort, at two envelopes each.
    During backfill, `touch` (`repo/sync/backfill.rs`) adds the card's create and its entry's create and tags.
    That makes 5,000 and the deck's own, over `MAX_PUSH_ITEMS`, so `admit` (`repo/sync/capture.rs`) refuses the write.
  - The reset fails with `db.update`. Nothing is lost, and it works once backfill has finished.
- REPO-16. Risk, Later: after a heal restore, a second copy of the file can go unnoticed.
  Decision: fixed by item 7.
  - `begin_heal` (`crates/koloda/src/repo/sync/heal.rs:102`) leaves `last_observed_server_seq` at its value from before
    the restore. `standing` (`outbox.rs:867`) looks for another copy's pushes only above that value.
  - Example: the file saw 100 consumed, and the restored server stands at 50. A copy then pushes 51 to 70.
    The file takes them for its own, and its pull leaves them out, since both share a device id.

### Resolved deferred entries

None.

## Open questions

- [x] 1. HOST-5: does the phone keep an Add card draft? — yes (human, 2026-12-28).
  It keeps one draft, the last one, saved when the app leaves the foreground.
  Opening "Add a card" for the same deck shows it again. Going back still discards it.
- [x] 2. HOST-3: how far does the clean-up go? — empty the vault when the app starts with a blank database
  (human, 2026-12-28). A profile's key left by a kill between two writes stays, and is deferred.
  Listing the vault's keys at every start would cover both on the phone, but a mistake in it would delete a key or
  sync token in use.

## Plan

- [x] 1. Keep the phone's preferences when a write is cut off (HOST-2)
  Goal: `createPreferencesStorage` writes the whole text to a second file beside `preferences.json`, then moves it
  over the first, with the library's synchronous calls, so writes run in order.
  At launch it reads the second file when the first is missing or does not parse.
  Constraints: `apps/mobile/src/host/preferences.ts` and its test.
  A failed write still keeps the choice for this launch.
  The fallback read is needed: on iOS, a move with `overwrite` deletes the old file before it moves the new one.
  Done when: tests cover a write cut off in the second file, a stop between the delete and the move, and two quick
  changes; `bun run check:changed` passes.
  Commit: Keep the phone's preferences when a write is cut off
  Depends on: none

- [x] 2. Empty the phone's secret vault on a first launch (HOST-3)
  Goal: the `koloda-secrets` module gains `clear`, which deletes every item of its service on iOS and every entry of its
  preferences on Android. Boot calls it when `get_db_status` is `blank`, before it seeds the database.
  AI-PROVIDERS.md (§Storage) says that a reinstalled phone app starts without the old keys.
  Constraints: `blank` means that no settings row exists; Replace and an accepted restore keep those rows, so neither
  clears the vault. A failed clear is logged and does not stop the start. No secret and no key name reaches JS.
  Done when: a test shows that a blank database clears the vault before the seed and that any other does not;
  `apps/mobile/README.md` (§Device checks) gains a check for reinstalling on iOS; `bun run check:changed` passes.
  Commit: Empty the phone's secret vault on a first launch
  Depends on: none

- [x] 3. Run the phone's boot work once per launch (HOST-4)
  Goal: the boot query uses `staleTime: "static"`, as `syncStartQuery` does.
  Constraints: a boot that failed can still run again.
  Done when: a test runs the boot query, invalidates every query, and sees one run, as `start-sync.test.ts` does for the
  sync start; `bun run check:changed` passes.
  Commit: Run the phone's boot work once per launch
  Depends on: none

- [x] 4. Keep a half-typed new card when the system closes the phone app (HOST-5)
  Goal: when the app leaves the foreground, the Add card form saves its text to the phone's preferences, with the deck
  and the template. The form for that deck and template opens with it.
  Adding the card, or going back, removes it. A form with no text saves nothing.
  CARDS.md (§Mobile App) says so, and `docs/decisions/STORAGE-BUCKETS.md` lists the new key as device-local.
  Constraints: one draft; a later one replaces it. The restored text counts as typed, so a synced change does not
  overwrite it. The edit form does not change. Regenerate the assistant's help, which holds the specs.
  Done when: tests cover the save, the restore, another deck, an added card, and going back; `apps/mobile/README.md`
  (§Device checks) gains a check with the process killed in the background; `bun run check:changed` passes.
  Commit: Keep a half-typed new card when the system closes the phone app
  Depends on: 1, 3

- [x] 5. Read preset weights in Rust as TypeScript does (CORE-2, SRS-3)
  Goal: `parse_weights` clamps each parsed weight to the finite f32 range.
  The FSRS crate then clips it to its bounds.
  `parse_weights` and the weights check in `algorithms_fsrs.rs` trim with `trim_js_whitespace`.
  Constraints: keep parsing as f32 before the clamp, so no other weight rounds differently. The stored text stays as
  the user typed it.
  Done when: `crates/koloda/tests/cases/algorithms-fsrs.json` has a byte order mark case, which both twins run;
  integration tests save a preset with `1e39`, move a deck to one, and delete a preset with one as the successor;
  `bun run check:changed` passes.
  Commit: Read preset weights in Rust as TypeScript does
  Depends on: none

- [x] 6. Let a bulk reset run while the first upload does (REPO-15)
  Goal: `reset_cards_progress` starts a new cohort by what the current one holds, not by a count of cards.
  It starts one once the cohort holds 2,000 envelopes, the engine's batch
  (`PUSH_ITEMS` in `crates/koloda-sync/src/push.rs`).
  Constraints: a card's reset and its blank scheduling stay in one cohort. The reset stays one transaction.
  Outside backfill, a cohort still holds a thousand cards.
  Done when: a test resets 1,000 tagged cards right after enrolling, before any backfill batch, and no cohort passes
  `MAX_PUSH_ITEMS`; the existing cohort test in `cards_sync_integration_tests.rs` passes unchanged;
  `bun run check:changed` passes.
  Commit: Let a bulk reset run while the first upload does
  Depends on: none

- [x] 7. Notice another copy of the file after a heal restore (REPO-16)
  Goal: `begin_heal` lowers `last_observed_server_seq` to the restored cutoff of the file's own sender, or to 0 when the
  restore does not list it. It never raises the value.
  PROTOCOL.md (§Server restore, Heal, step 1) says so.
  Constraints: use the cutoff, not the `last_sender_seq` that came with the restore, since the other copy may already
  have raised that one. After two restores met at once, the cutoff may be below this file's own accepted seqs.
  The file then forks once without need, which loses nothing. A file that waits for Add or Replace is left alone.
  Done when: an engine test in `restore_tests.rs` copies a file, restores an older backup, lets the copy push first, and
  sees the file fork and take the copy's writes; it fails without the fix; `bun run check:changed` passes.
  Commit: Notice another copy of the file after a heal restore
  Depends on: none

Items 1 to 3 and 5 to 7 fix bugs in work on `main`, so each commit carries an `Escapes:` line.
The audits name `727fd9c7` for REPO-15, and `36905ca7` and `88e6a394` for CORE-2; the implementer finds the rest.

## Outcome

All eight findings are fixed, HOST-3 only for a deleted app.

- A save of the phone's own preferences that is cut off keeps the old values or the new ones.
  The next launch finishes a move that was cut off, so a second stop loses nothing either.
- The phone empties its secret vault when it starts with a blank database.
- Add, Replace, and an accepted restore no longer run the phone's boot work again.
- The phone keeps a half-typed new card when the system closes the app.
  The form starts empty if the deck has another template by then, and the text of a removed field does not come back.
- Rust reads a weight past the f32 range as the largest f32, and trims weights as JavaScript does.
- A bulk reset starts a new cohort at 2,000 envelopes, so it also works while the first upload runs.
- After a heal restore, a file looks at every receipt above its own cutoff, so it notices a copy that pushed first.
- CARDS.md, AI-PROVIDERS.md, PROTOCOL.md, STORAGE-BUCKETS.md, and the phone's and sync READMEs describe the rules.

Checks: `bun run check:changed` passed on `d5a8fdc4b`; after it, only files under `tasks/` changed.
With the crates as at that commit, 300 random histories of each test pass (seeds 20261228 to 20261527).
On the Android emulator (API 36, debug build), the device check for a card draft after the app is killed passed.
No iOS build ran, so the Swift that empties the vault has not been compiled, and no device has run that step.

Two things are left for later, in `tasks/DEFERRED.md`:

- the secrets that a removed AI profile leaves when the app is killed between the two writes (HOST-3);
- the iPhone check of deleting the app and installing it again.

Spec: docs/specs/AI-PROVIDERS.md, docs/specs/CARDS.md
Review: blocking 2 (FUNCTIONAL-SPECIFICATIONS §Living document: CARDS did not say when the phone's card draft does not come back; TESTING §Coverage: a draft of another template and a field the template has lost had no test), nit 1 (item 1: after a stop between the delete and the move, the next save wrote over the only copy of the preferences), all fixed; out of scope 1 (PROTOCOL §Conformance cases: no case for a copy that pushes first after a heal restore)
Change rounds: 1

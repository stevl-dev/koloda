# Phone façade and host commands audit fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/MOBILE-HOST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/APP-ROLES.md, agents/ADD-HOST-COMMAND.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/BACKWARDS-COMPATIBILITY.md, agents/VERIFY.md, agents/DECISIONS.md, agents/MARKDOWN.md, apps/mobile/README.md, apps/electron/IPC.md, crates/koloda-host/README.md, libs/native-host/README.md
Flow: local

## Intent

Settle every finding of two audits as one task: the phone's Rust façade and its TS boundary (`mobile-rust`, MOBR),
and the native hosts' data commands (`host-commands`, HOST).

- Both reports are in the audit round of 15-16 Dec 2026, written at `5137e7bb` (`main`).
- `media-audit-fixes` already fixed MOBR-1, MOBR-2, HOST-1, HOST-3, and HOST-9; they are listed below as skipped.
- Findings of other audits in that round that are the same defect are taken here too, so the later tasks for those
  areas skip them as fixed here: `mirror-desync` MDS-3, and the `TS-RUST-DOMAIN-MIRRORING.md:18` part of
  `host-desync` HDS-5.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- the façade's trap comments sit on the calls they describe, and its tests cover only what the façade owns;
- the phone's sync event pump survives a bad event and logs engine errors, and AI keys no longer wait on sync's start;
- the phone's error shape is tied to the generated bindings at typecheck;
- every generated type with a TS twin is held to it both ways;
- desktop main's own command calls see the same JS shapes as the phone's;
- `check:host-types` builds in the cached target directory;
- the decisions and the package docs say what the code does.

Triage checked each finding again at `95248720`, where this task branches.
Since `5137e7bb`, `card-variants`, `card-tags`, and `media-audit-fixes` landed.
The entries rename moved `AddCardsItemResult` to `AddEntriesItemResult` and `InsertCardsItemError` to
`InsertEntriesItemError`; `facade_tests.rs` now has 30 tests.
Every other finding holds; line numbers below are at `95248720`.

The reports' verdicts: both packages are in good health, with no Must-fix.
The façade is small, every data call goes through `koloda_host::dispatch`, and the sync and optimizer hosts are shared.
The `host_commands!` macro keeps each command's name, flags, dispatch arm, and TS type in one place.
The debt is residue of recent moves, at the edges where later tasks did not carry the recipe through.

## Scope

In: every finding below.
Out: the rest of HDS-5 (`agents/DB.md` on the phone's connection and migration mismatch), which depends on HDS-2 and
stays with the `host-desync` task.

Entries use the reports' numbers; findings taken from other audits keep their own.

### Spec violation

- MOBR-1. Spec violation, Should-fix: the façade kept a per-command `attachment_file` export duplicating
  `get_attachment_file`.
  Decision: skipped, fixed in `media-audit-fixes`.
- MOBR-2. Spec violation, Should-fix: the phone README said card images load from a cache the façade writes.
  Decision: skipped, fixed in `media-audit-fixes`.
- HOST-1. Spec violation, Should-fix: same defect as MOBR-1.
  Decision: skipped, fixed in `media-audit-fixes`.
- MOBR-3. Spec violation, Later: the mirroring decision still calls the phone a spike and its vault Keystore-only.
  Decision: fixed by item 8. HDS-5's line-18 part is the same defect.
  - `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md:18`: "Mobile (`apps/mobile`, spike)";
    `docs/decisions/APP-ROLES.md:12` and `apps/mobile/README.md:6` make the phone a product.
  - `TS-RUST-DOMAIN-MIRRORING.md:85`: "Mobile keeps them in its Keystore vault"; since `25265269`, iOS keeps them in
    the Keychain (`apps/mobile/modules/koloda-secrets/ios/KeychainVault.swift`).
- HOST-2. Spec violation, Should-fix: the decision's list of main-only commands omits `add_attachment`.
  Decision: fixed by item 8.
  - `docs/decisions/HOST-COMMANDS.md:16-18` names three main-only commands; `crates/koloda-host/src/commands.rs:215`
    made `add_attachment` `MainOnly` in `ec8399ed`, and `crates/koloda-host/tests/dispatch.rs:87` pins four.
  - The `INVARIANT` on `Exposure` (`crates/koloda-host/src/lib.rs:30-31`) gives three reasons and misses this one.
  - `apps/electron/IPC.md` and `apps/electron/src/koloda-db.ts` are current.

### Risk

- MOBR-4. Risk, Should-fix: `sync_events`'s `INVARIANT` slid onto `sync_tick`, which is queued.
  Decision: fixed by item 1; the queuing stays.
  - `apps/mobile/src-rust/src/lib.rs:183`: "INVARIANT: not queued on a worker, since it waits for the engine; every
    call queued behind it would wait too." It heads `sync_tick` (`:186`), which queues on the sync worker
    (`run_sync`); `sync_events` (`:195`), the call it was written for, has no comment.
    `fb6b2d49` wrote it above `sync_events`; `4c3c00bd` inserted `sync_tick` between them.
  - An agent who trusts it may move `sync_tick` off the worker, or queue `sync_events`, which would block the worker
    until the next event.
  - `sync_tick`'s queuing has no stated reason: a tick holds the sync worker for up to `BACKGROUND_BUDGET.wall`
    (60 s, `src/sync.rs:13-16`), plus any wait on the engine's cycle lock.
    A join, preview, or device list from the open app in the same process waits behind it.
    That process is rare (the background task runs mostly without the app), so the wait is accepted and stated.
- MOBR-5. Risk, Later: the phone's event pump drops engine errors and stops at the first event that throws.
  Decision: fixed by item 2.
  - `apps/mobile/src/host/start-sync.ts:39-43`: one `for (;;)` loop started with `void` (`:33`); a throw in
    `applySyncEvent` or `JSON.parse` ends it silently, and the UI hears no more changes until a restart.
    Desktop has no such single point: each event is its own callback (`apps/electron/src-rust/src/sync.rs`).
  - A plausible throw: `refreshKinds` indexes `DATA_KIND_QUERY_KEYS[kind]` for each kind Rust sends
    (`libs/core-react/src/lib/cache-refresh.ts`), and `DataKind` is written by hand.
  - `apps/mobile/src/host/sync-events.ts:10-24` has no `error` case though the type admits one (`:6`); the engine's
    `Event::Error` is dropped with no log. Desktop main logs it (`apps/electron/src/sync-ipc.ts`).
- MOBR-6. Risk, Later: AI keys depend on sync's start to register the vault.
  Decision: fixed by item 3, by registering at boot.
  - On the phone the AI repo reads secrets through the host store (`crates/koloda/src/app/secrets.rs:30-34`), filled
    only by `register_secret_vault` (`apps/mobile/src-rust/vault/src/lib.rs`); before it every read fails with
    "No secret store is set".
  - JS registers the vault only in `startSync` (`start-sync.ts:30`) and the background task
    (`background-sync.ts:24`); every comment frames it as sync's precondition.
  - It works because `startSync`'s query runs in the render that shows the first screen (`boot.tsx:57`); a change that
    delays or skips sync's start leaves Settings → AI and the assistant without keys.
  - `start-sync.test.ts:10` mocks the registration and never asserts it.
- HOST-3. Risk, Should-fix: the phone never ran `sweep_attachments`.
  Decision: skipped, fixed in `media-audit-fixes`.
- HOST-4. Risk, Should-fix: the Zod twin check misses generated types, against its own header.
  Decision: fixed by item 5, with MDS-3 (the same defect, for its first three types).
  - `libs/native-host/src/lib/generated-types.test.ts:5-6` says a generated type without a pair is nested in a
    checked one or exists only at the host boundary; `libs/native-host/README.md` says "each generated type and its
    Zod twin".
  - Generated types with a TS twin and no pair: `DeckSubtreeTotals` ↔ `@koloda/srs` `DeckSubtreeTotals`;
    `ResetCardsProgressData` ↔ `@koloda/srs` `ResetCardsProgressData`; `ConversationListItem` ↔ `@koloda/app`
    `ConversationListItem`; `SetConversationInput` ↔ `@koloda/app` `SetConversationData`;
    `AddEntriesItemResult` / `AddEntriesItemError` ↔ `@koloda/srs` `InsertEntriesResponse` item /
    `InsertEntriesItemError`; `AlgorithmDeck` and `TemplateDeck` ↔ `@koloda/srs` `DeckWithOnlyTitle`.
  - Rule: `agents/ADD-HOST-COMMAND.md` step 3. The typed call sites hold one direction per type, so a field added on
    the other side's optional end passes unnoticed. The shapes match today.
- HOST-5. Risk, Later: desktop main's `call` types timestamps as `Date` but returns strings.
  Decision: fixed by item 6.
  - `apps/electron/src/koloda-db.ts:41-43` types `call`'s result as `HostCommandResult<C>` (timestamps `Date`), while
    its `WHY` says they arrive as RFC 3339 strings, since main never runs `fromWire`.
  - The phone's assistant tools get revived `Date`s for the same commands through `command`
    (`apps/mobile/src/host/facade.ts`); desktop main's tools get strings (`apps/electron/src/ai-ipc.ts:99-119`).
  - No main caller reads a timestamp today; a shared tool helper that does date math (as
    `libs/srs/src/lib/statistics-distributions.ts` does on `lastReviewedAt`) would compile and throw on desktop only.

### Improvement

- MOBR-7. Improvement, Should-fix: most façade tests re-test repo rules through `dispatch`.
  Decision: fixed by item 4.
  - `apps/mobile/src-rust/tests/facade_tests.rs` has 30 tests. Since `33a15cf8`, `dispatch` is `koloda_host::dispatch`
    plus the sync notification; 23 still check repo rules through it: the unknown command (`:176`, twin at
    `crates/koloda-host/tests/dispatch.rs:72`); the settings patch and validation (`:190`, `:216`); the 19 card, deck,
    template, and algorithm tests from `:281` to `:1141`; and the conversations test (`:1294`).
  - `agents/TESTING.md` §One home per behavior; `agents/ADD-HOST-COMMAND.md` names no façade test for a command.
  - What the façade owns: the round trip over a real file (`:73`), the instance per path (`:150`), the malformed-JSON
    envelope (`:161`), the optimizer's three tests (`:1365`, `:1388`, `:1403`), and that the phone may call a
    main-only command, the one façade-owned claim inside the AI test (`:1230`).
  - Missing and owned by the façade: that `dispatch` notifies sync after a `notifies_sync` command.
- MOBR-8. Improvement, Later: the TS error-shape test builds the rejection by hand.
  Decision: fixed by item 3.
  - `apps/mobile/src/host/facade.ts:10-16` duck-types the error as `{ tag: "App", inner: { code, details } }`, and
    `facade.test.ts:6` rejects with a literal of that shape. The real shape is generated
    (`apps/mobile/native/src/generated/koloda_mobile.ts`); a bindings upgrade that changes it turns every façade
    error into `unknown` on the device while the test still passes.
- HOST-6. Improvement, Should-fix: `check:host-types` builds into a target directory CI never caches.
  Decision: fixed by item 7.
  - `tools/generate-host-types.ts:17-20` runs `cargo run -p koloda-host --features ts --example export_ts` with no
    `CARGO_TARGET_DIR`, so it builds into `target/`; every Nx Rust target uses `dist/target/koloda`, the only
    directory CI caches (`.github/workflows/ci.yml:94-96`).
  - In CI run 49583924442 the step took 92 s, against 10.6 s for `cargo test -p koloda-host` on the cached directory.
- HOST-7. Improvement, Later: two dispatch tests re-test repo rules without a second-door reason.
  Decision: fixed by item 4.
  - `crates/koloda-host/tests/dispatch.rs:128-135` (`test_dispatch_adds_a_file_by_its_path`) asserts the mime and size
    that `crates/koloda/tests/integration/attachment_files_integration_tests.rs` pins; the next test's `add_ogg`
    already proves the command takes a path.
  - `dispatch.rs:159-165` (`test_dispatch_adds_images_alone_from_bytes`) repeats
    `crates/koloda/tests/domain/attachments_tests.rs`; its host-owned part, that `add_attachment` routes to
    `add_image_attachment`, carries no `// WHY:`.
- HOST-8. Improvement, Later: `host-commands.ts` re-exports generated symbols, one with no importer.
  Decision: fixed by item 5.
  - `libs/native-host/src/lib/host-commands.ts:5-9` imports `HOST_COMMANDS` and `HostCommands` from `src/generated/`
    and exports them again. No importer of `HostCommands` outside the lib; one of `HOST_COMMANDS`,
    `apps/electron/src/data-ipc.test.ts:1`.
  - Rule: `agents/CODE-STYLE.md` §Avoid Reexports.
- HOST-9. Improvement, Later: orientation docs lagged the media changes.
  Decision: skipped, fixed in `media-audit-fixes`.

### Product decision

- MOBR-9. Product decision, Later: stale committed bindings are caught only by a manual workflow.
  Decision: fixed by item 9 (question 1).
  - `apps/mobile/README.md` asks to rerun `bindings` and commit `native/src` after a façade API change; the only
    check is the `Android` workflow's clean-tree step (`.github/workflows/android.yml`), run by hand and not required.
  - `check:push` and CI type-check JS against whatever bindings are committed; a façade change without regenerated
    bindings lands green and fails on the device at `uniffiEnsureInitialized` (the README's 2026-12-03 finding).
  - The host types have a gate of their own (`check:host-types`); the bindings that carry them to the phone do not.

## Open questions

- [x] 1. MOBR-9: should stale bindings fail a required check? — yes, option 1.
  Option 1: a check in `check:rust-push` (local push gate and the CI rust job) that builds `koloda-mobile` for the
  host, runs `ubrn generate jsi bindings` into a scratch directory, and diffs its TS against the committed
  `apps/mobile/native/src/generated` (the C++ output is gitignored).
  The `bindings` target already does this on the host, with no Android NDK; the cost is a debug library build of
  `koloda-mobile` beside its test build.
  Option 2: keep the manual workflow, accept that drift shows on a device, and say so in the README.
  Recommended: option 1.

## Plan

- [x] 1. Put the façade's sync trap comments on their calls (MOBR-4)
  Goal: in `apps/mobile/src-rust/src/lib.rs`, move the `INVARIANT` back above `sync_events`.
  Give `sync_tick` a `WHY` for its queuing: it queues on the sync worker, so a foreground sync call in the same process
  may wait up to the background budget behind it.
  Constraints: comments only; the queuing stays.
  Done when: `cargo clippy -p koloda-mobile --all-targets` passes.
  Commit: Put the façade's sync trap comments on their calls
  Depends on: none

- [x] 2. Keep the phone's sync event pump alive past a bad event (MOBR-5)
  Goal: in `apps/mobile/src/host/start-sync.ts`, handle each event in its own `try` and `console.error` what fails, so
  one throw no longer ends the loop.
  Give `applySyncEvent` (`sync-events.ts`) an `error` case that `console.error`s the engine's message, as desktop main
  does.
  Tests: in `start-sync.test.ts`, an event that throws is logged and the next event still applies; in
  `sync-events.test.ts`, an `error` event is logged.
  Done when: the pump test fails without the change; `nx run @koloda/mobile:test` passes.
  Commit: Keep the phone's sync event pump alive past a bad event
  Depends on: none

- [x] 3. Register the phone's vault at boot and tie its error shape to the bindings (MOBR-6, MOBR-8)
  Goal: call `registerSecretVault()` in boot before `aiRuntimeAtom` is set (`components/boot.tsx`), keep the call in
  the background task, and drop it from `startSync`.
  Reword the vault comments (`vault/src/lib.rs`, `modules/koloda-secrets/index.ts`, `start-sync.ts`) to say that sync
  and AI keys both need it.
  In `facade.ts`, tie `MobileErrorShape` to the generated `MobileError` type so `typecheck` fails when they part,
  without loading the native module at runtime.
  Tests: the boot test asserts the registration ran before the AI runtime was set, if boot has a test that reaches
  that point; otherwise `start-sync.test.ts` loses its mock and the item names where the order is held.
  Constraints: the type tie is type-only; the screens' Jest tests still never load the native module.
  Done when: `nx run @koloda/mobile:test` and `nx run @koloda/mobile:typecheck` pass, and changing the generated
  error's shape by hand makes `typecheck` fail (then reverted).
  Commit: Register the phone's vault at boot and tie its error shape to the bindings
  Depends on: none

- [x] 4. Keep the host tests to what each host owns (MOBR-7, HOST-7)
  Goal: delete the 23 second-door tests in `apps/mobile/src-rust/tests/facade_tests.rs`, after checking that each rule
  has its test in `crates/koloda` or `crates/koloda-host`; a rule without one moves there first.
  Trim the AI test to the phone calling a main-only command.
  Add a façade test that `dispatch` notifies sync after a `notifies_sync` command, if a seam observes it without a
  server; otherwise say in the report that none exists.
  In `crates/koloda-host/tests/dispatch.rs`, delete `test_dispatch_adds_a_file_by_its_path` and give
  `test_dispatch_adds_images_alone_from_bytes` a `// WHY:` naming the routing it pins.
  Constraints: no change to non-test code unless a seam for the notification test needs one, named in the commit body.
  Done when: `cargo test -p koloda-mobile -p koloda-host -p koloda` and `cargo clippy --all-targets` on those crates
  pass.
  Commit: Keep the host tests to what each host owns
  Depends on: none

- [x] 5. Hold every generated twin both ways and drop the forwarding exports (HOST-4, MDS-3, HOST-8)
  Goal: add the eight pairs listed under HOST-4 to `libs/native-host/src/lib/generated-types.test.ts`, both ways, and
  any generated type with a twin that landed since the audit.
  Reword the header to say a twin may carry another name.
  In `libs/native-host/src/lib/host-commands.ts`, drop the forwarding exports of `HOST_COMMANDS` and `HostCommands`;
  `apps/electron/src/data-ipc.test.ts` reads the list another way (a package export of the generated list, or
  `RENDERER_COMMANDS` against the main-only names).
  Done when: `nx run @koloda/native-host:typecheck` (or `tsc -b`) passes, a field changed on one side of a new pair
  makes it fail (then reverted), and `bun run check:changed` passes.
  Commit: Hold every generated twin both ways
  Depends on: none

- [x] 6. Give desktop main's own command calls revived timestamps (HOST-5)
  Goal: in `apps/electron/src/koloda-db.ts`, type `call`'s result as the wire form, and give main's own callers
  (`ai-ipc.ts`, `media-ipc.ts`, `media-protocol.ts`) a typed wrapper that runs `fromWire`, as the phone's `command`
  does; `data-ipc.ts` keeps forwarding the raw JSON.
  Constraints: the renderer's channels and the addon are unchanged.
  Done when: `nx run @koloda/electron:typecheck` and `nx run @koloda/electron:test` pass.
  Commit: Give desktop main's own command calls revived timestamps
  Depends on: none

- [x] 7. Build the host types in the cached target directory (HOST-6)
  Goal: in `tools/generate-host-types.ts`, pass `CARGO_TARGET_DIR` to `spawnSync` (the caller's, else
  `dist/target/koloda`).
  Done when: `bun run check:host-types` passes and builds under `dist/target/koloda`.
  Commit: Build the host types in the cached target directory
  Depends on: none

- [x] 8. Correct the host decisions (HOST-2, MOBR-3, HDS-5 in part)
  Goal: add `add_attachment` to `docs/decisions/HOST-COMMANDS.md`'s main-only list (desktop main stores a link
  embed's fetched bytes; the renderer sends card files by path), and a fourth reason to the `Exposure` `INVARIANT` in
  `crates/koloda-host/src/lib.rs`.
  In `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`, drop "spike" from the phone's row (`:18`) and say "its platform
  vault (the Android Keystore or the iOS Keychain)" at `:85`.
  Constraints: docs and comments only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Correct the host decisions
  Depends on: none

- [x] 9. Fail the push gate on stale phone bindings (MOBR-9)
  Goal: a script `tools/check-mobile-bindings.ts` builds `koloda-mobile` for the host (in `dist/target/koloda`), runs
  `ubrn generate jsi bindings` into a scratch directory, drops the vault's TS files as the `bindings` target does, and
  fails with the differing file names when the output differs from `apps/mobile/native/src/generated`.
  `check:rust-push` runs it as `check:mobile-bindings`, so the local push gate and the CI rust job both do.
  Point the `bindings` target at the same target directory if the script needs it, and update
  `apps/mobile/README.md`'s line on rerunning `bindings` to name the check.
  Constraints: no change to the generated files or to the turbo-module step.
  Done when: the check passes on the branch, fails after a façade export is renamed without regenerating (then
  reverted), and `bun run check:changed` passes.
  Found while implementing: `bunx ubrn` compiles its own CLI on first run (about 2¼ minutes from cold here), so CI
  caches that workspace as the Android workflow does, and Install moves before the Cargo cache in `ci.yml` and
  `nightly.yml`; the check also joins the rust track of `check:changed` and `check:affected`.
  Commit: Fail the push gate on stale phone bindings
  Depends on: 3

## Outcome

Every finding of both audits is fixed here or was fixed in `media-audit-fixes`; MDS-3 and the
`TS-RUST-DOMAIN-MIRRORING.md:18` part of HDS-5 are fixed here, and the later tasks list them as such.

- The façade's sync trap comments sit on their calls; `sync_tick` keeps its queuing, with its reason.
- The phone's sync event pump logs an event that fails and goes on, and logs the engine's errors.
- The phone registers its vault at boot, so AI keys no longer wait on sync's start; boot has no test, so an
  INVARIANT in its query holds the order.
- The phone's error shape is read off the generated `MobileError`, so a bindings change fails `typecheck`.
- The façade tests keep only what the façade owns (7 of 30); two rules moved to `koloda`'s tests first.
  No seam observes `dispatch`'s sync notification without a running engine, so it has no test.
- Every generated type with a TS twin is held to it both ways; an added optional field still passes, as for every
  pair.
- Desktop main's own command reads revive timestamps through `command`; `call` is typed as the addon's JSON.
- `check:host-types` builds in `dist/target/koloda`, and `check:mobile-bindings` fails the push gate and CI on stale
  phone bindings; CI caches `ubrn`'s own workspace for it.

The `assistant-data-access` and `assistant-chat` desktop e2e specs passed at `31187e90`.
Left for later: the phone checks (`tasks/DEFERRED.md`).

Spec: none — host internals, decisions, and checks; no user-visible behavior changed
Review: not run
Change rounds: 0

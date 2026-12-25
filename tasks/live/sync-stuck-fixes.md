# Sync stuck fixes

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync/README.md, crates/koloda/src/repo/sync/README.md, crates/koloda-server/README.md, crates/koloda-host/README.md, crates/koloda/tests/cases/README.md, apps/mobile/README.md, docs/specs/SYNC.md, docs/specs/ENTRIES.md, docs/decisions/MOBILE-HOST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/I18N.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

One failure must not stop the rest of sync, and a device must always have a way out that keeps its data.

- ENG-1 to ENG-3 come from the audit report `tmp/audits/sync-engine.md`, PROTO-1 and PROTO-2 from
  `tmp/audits/sync-proto.md`, SRV-1 to SRV-3 from `tmp/audits/sync-server.md`, REPO-11 and REPO-12 from
  `tmp/audits/sync-repo.md`, and HOST-1 from `tmp/audits/phone-host.md`.
  All audited `3d155595`, on 23 and 24 December 2026.
- Triage read the cited code again at `9e13613a`, where this task branches; all of them hold.
  It ran no test.
- The audit reproduced ENG-1, ENG-2, REPO-11, REPO-12, SRV-1, and HOST-1 with failing tests.
  The tests of the first four still failed at `22fdf6d4`.
  ENG-3 and SRV-2 are from reading only.
- The audit tried a fix for HOST-1 only, in a test vault.
- Line numbers below are at `9e13613a`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the reports.

Done when:

- a device whose changes the server refuses still receives cards, and their images, from the others;
- one file that never finishes on a slow network does not keep the other files waiting;
- a server restored from a backup made before a schema raise stops no device;
- an entry too large to sync is refused where the user can shorten it, and never stops sync;
- a phone set up from another phone can leave the space, join it again, and open its AI profiles, with its cards and
  reviews kept.

## Scope

In: every finding below.
Out:

- the other phone findings of the same report, HOST-2 to HOST-5, all Later: preferences cut off by a kill, secrets left
  after their profile, the boot work running twice, and the Add card draft;
- REPO-15, REPO-16, REPO-18, and the skipped half of REPO-19, all Later;
- the findings on the assistant's writing tools (ASST-1 to ASST-5), planned as the next task;
- stopping phone-to-phone transfers (question 1);
- template content, tags, and settings past the envelope limit: no size limit covers them, and no ordinary use reaches it.

### Should-fix

- ENG-1. Risk, Should-fix: a device whose push is refused also stops receiving.
  Decision: fixed by item 1.
  - `cycle.rs:150` (`pushed?`) returns the push error before the `hot` pull at `:154`.
  - A server below its disk reserve answers every push of a new write with `507`, but still answers pulls.
    A device with one unsent edit then shows nothing from the others until the operator frees disk.
    `409 schema_read_only` does the same (REPO-11).
  - Measured: after three cycles, each refused with `InsufficientStorage`, the other device's card was still missing.
  - `engine.rs` also runs transfers only after success or clock skew, so a card that did arrive would lack its image.
    Found during triage.
  - Introduced by `aeddbaff`.
- ENG-2. Risk, Should-fix: one download that never finishes keeps all other files waiting.
  Decision: fixed by item 2.
  - A transfer whose body does not arrive within the 120-second timeout (`transport.rs:29`) fails with no reply.
    `settle_fetch` and `settle_upload` in `crates/koloda-sync/src/attachments.rs` return that error, which ends the
    cycle's transfers, and nothing moves its `next_attempt_at`.
    The queue goes by that time and the id, so the next cycle starts with the same file.
  - An 8 MiB chunk needs about 70 KB/s to make the timeout, and a 5 MiB image about 44 KB/s.
  - Measured: after five cycles, 20 requests for the first image, and the second one never arrived.
  - In `tasks/archive/sync-engine-audit.md`, question 4, the human kept such a failure ending the cycle's transfers, so a
    server that goes down does not defer every queued file one by one. The fix keeps that.
  - Introduced by `dc775af9`.
- REPO-11. Risk, Should-fix: a push under way at a restore from before a raise stops sync.
  Decision: fixed by item 3.
  - A push goes out at the raised schema and its reply is lost. The operator then restores a backup from before the raise.
    The rows go out again with the same bytes, since `reseal_unsent` (`outbox.rs:533`) skips rows in flight and
    `begin_heal` (`heal.rs:100`) leaves them there.
    Every push is refused with `schema_read_only`, until the operator raises the schema again.
  - Taking every row out of flight is not enough: `standing` (`outbox.rs:821`) reads a row not in flight, at or below the
    record's `last_sender_seq`, as another copy's push, and the file forks.
    Rows above it were never taken by the restored server, so those are safe.
    A row at or below it is a replay, which the server answers without checking its schema (`push.rs:129`).
  - `release_held` (`outbox.rs:387`) and `requeue_consumed` (`:412`) put held writes back at the schema they were held at,
    so a write held for `quota` before such a restore is refused the same way. By reading only.
  - Introduced by `1832b305`.
- REPO-12. Risk, Should-fix: one very large entry from before enrolling stops all sync.
  Decision: fixed by items 4 and 5, per question 2.
  - An envelope carries at most 512 KiB of payload and 16 KiB of header (`crates/koloda-sync-proto/src/envelope.rs:11`).
    The seal in `capture.rs:371` fails the backfill batch, and with it every cycle.
    Nothing is sent or received, and the error does not name the entry: "Envelope is 614975 bytes, over the 540736-byte
    limit".
  - On an enrolled device the save itself fails instead, with the same developer text.
    While the backfill is stuck, so does a grade of one of the entry's cards, since capture seals the entry first
    (PROTOCOL.md §Backfill). By reading only.
  - The header lists each linked file with a 64-character id, so an entry with about 240 files is past the header's limit
    too. Found during triage, by reading only.
  - Nothing limits an entry's size when it is saved.
    The backlog's `anki-import` makes such an entry likely.
  - Introduced by `1a54b761`.
- HOST-1. Risk, Should-fix: after an Android phone-to-phone transfer, the new phone can neither sync, nor leave its space,
  nor open its AI profiles.
  Decision: fixed by item 6, per question 1.
  - `android.allowBackup: false` does not stop such transfers on some manufacturers' devices since Android 12
    (Google's "Behavior changes: Apps targeting Android 12").
    The database and the encrypted secrets arrive, but the key stays in the old phone's Keystore.
  - `KeystoreVault.get` then makes a new key, fails to decrypt with `AEADBadTagException`, and throws.
  - Sync stops with that error. "Leave" fails with it, since `detach` (`crates/koloda-sync/src/devices.rs:64`) handles a
    missing token and not an unreadable one. The list of AI profiles does not open.
    Clearing the app's data is the only way out, and it loses what the new phone changed since.
  - On iOS the secrets never move, so they read as missing there already.
  - With a missing token, the status is a generic error that does not say to leave the space. Found during triage.
  - Not seen on a real phone. Introduced by `f95831ff`.

### Later

- ENG-3. Risk, Later: leaving a space during a fork can leave the file attached.
  Decision: fixed by item 7.
  - `detach` does not take the cycle lock. If it runs between a fork's call and its switch, `switch_device`
    (`crates/koloda/src/repo/sync/switch.rs:33`) clears `detached_at`, and the file is attached again under the new id.
- PROTO-1. Spec violation, Later: the spec says transfers run for a file that is behind; the engine never does that.
  Decision: fixed by item 1, which changes the same sentence (`PROTOCOL.md:1414`).
- PROTO-2. Improvement, Later: no test pins the request limits to a number.
  Decision: fixed by item 8.
  - `crates/koloda-sync-proto/src/transport.rs:15` and `:47` to `:78`. Tests use the limits only through the constants.
    If someone lowered `MAX_PUSH_ITEMS`, every test would pass, and a server with the change would refuse an older app's
    commits for good.
- SRV-1. Risk, Later: a restore leaves versions behind that nothing refers to.
  Decision: fixed by item 9.
  - `crates/koloda-server/src/restore.rs:453` deletes the leases without the versions that only they kept.
    No device sees them, but they count toward the space's quota.
    Measured: one such version left after a restore. Introduced by `30adbcf0`.
- SRV-2. Risk, Later: one file that cannot be deleted leaves others behind for good.
  Decision: fixed by item 10.
  - `collect` (`crates/koloda-server/src/attachments.rs:338`) deletes the rows first and stops at the first file it cannot
    delete, so the files after it have no row left to find them by.
    The error also ends the pass of `collect_garbage` (`server.rs:206`), so later spaces wait for the next hour.
    Introduced by `31f89c91`.

### Product decision

- SRV-3. Product decision, Later: a full space also locks out the devices that could empty it.
  Decision: needs-decision, question 3.
  - A device that has been away for 90 days must download the space again before it may push, and a full space opens no
    download (`bootstrap.rs:202`, `push.rs:61`). If all of a user's devices are in that state, only the operator can help,
    by raising the quota.

### Resolved deferred entries

The reports list none.
Items 3 and 5 remove the entries for REPO-11 and REPO-12 from `tasks/DEFERRED.md`, under `crates/koloda`.

## Open questions

- [x] 1. HOST-1: should the library move to a new phone in such a transfer? — Yes (human, 2026-12-25).
  A user without sync keeps their cards that way. Only the secrets that cannot be read count as missing.
- [ ] 2. REPO-12: what happens to an entry that is too large to sync? — open
  Recommended: limit the size when an entry is saved, on every host, and check once before sync is turned on.
  The check names the first entry that is too large, and the user shortens it.
  The other way is to skip such an entry during sync and report it. Then its cards and reviews have to be skipped too,
  a later edit has to bring them all back, and the devices differ meanwhile.
- [ ] 3. SRV-3: how does a device that was away for 90 days get out of a full space? — open
  Recommended: keep raising the quota as the only way, and say so in the server's README.
  The other way lets such a device push deletes before it downloads the space, against what it last knew of it.

## Plan

- [ ] 1. Keep receiving while the server refuses a push (ENG-1, PROTO-1)
  Goal: a round whose push came back with a complete refusal still pulls `hot` and `cold`, and then ends with that refusal.
  - In `crates/koloda-sync/src/cycle.rs`, keep a `PushRefused` that the branches above `pushed?` did not handle, pull both
    lanes as now, and return the refusal at the end of that round.
    If the pull fails too, the refusal is still what the cycle reports.
  - In `engine.rs`, transfers also run after such a refusal. An upload answered `507` already waits.
  - PROTOCOL.md §Cycle: step 2 says that a refused push does not stop the pull, and the sentence on transfers names clock
    skew and a refused push instead of "a file that is behind".
    SYNC.md §When Sync Stops says that changes from other devices keep arriving.
  - Tests in `crates/koloda-sync/tests/engine/`: with the server below its disk reserve and one unsent edit, another
    device's card arrives with its image; the status still says that the push was refused, and the edit still waits.
  Constraints: a lost reply, a reply this app cannot read, a revoked or unknown device, a stamp ahead, `cursor_too_old`, and
  a file that is behind end the round where they do now. One push per round, as now.
  Done when: the new test fails on the old code and passes; the `koloda-sync` tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Keep receiving while the server refuses a push (body: `Escapes: aeddbaff`)
  Depends on: none

- [ ] 2. Let other files pass one that never finishes (ENG-2)
  Goal: a transfer that gets no reply waits out its backoff, and still ends the cycle's transfers.
  - In `settle_fetch` and `settle_upload`, a `Transport` error defers the transfer and is then returned, as is a `5xx` that
    is not a sync reply.
  - A download or upload in chunks that moved bytes in this attempt starts its backoff from the first step again, so a slow
    video that makes progress does not end up waiting for hours.
  - PROTOCOL.md §Upload: the sentence on a transfer that gets no reply says that it waits its backoff.
  - Tests in `attachments_tests.rs` and `media_tests.rs`: a first image that never gets a reply does not keep the second one
    from arriving; the same for an upload; one failure defers one file and not the queue.
  Constraints: the 120-second timeout and the chunk size stay. A policy or a metered network holds transfers as now.
  Done when: the new tests fail on the old code and pass; the `koloda` and `koloda-sync` tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Let other files pass one that never finishes (body: `Escapes: dc775af9`)
  Depends on: none

- [ ] 3. Send a push again at the schema a restored space takes (REPO-11)
  Goal: after a heal restore from before a raise, everything a device sends is sealed at the schema the space now writes.
  - `begin_heal` takes the `last_sender_seq` that came with the restore, which `apply_restore`
    (`crates/koloda-sync/src/restore.rs:29`) already has.
    Rows in flight above it leave flight; their cohorts become `fixed` and keep their stamps.
    The next device record then seals them again, or holds them as `space_schema`.
  - Rows at or below it stay in flight with their bytes, since the restored server answers them as replays.
  - `release_held` and `requeue_consumed` pair each row with its kind's current schema.
    A write of a group the space does not write yet stays in `sync_held` as `space_schema`.
  - PROTOCOL.md §Server restore, step 1, and §Schema versions say so. §Conformance cases gets the case.
    The REPO-11 entry leaves `tasks/DEFERRED.md`.
  - Tests: in `restore_tests.rs`, a push whose reply was lost, then a restore from before the raise: the device goes on
    sending and receiving, does not fork, and its change arrives after the next raise; the same where the backup already
    holds the push; the same for a write held for `quota`. In `sync_heal_integration_tests.rs`, which rows leave flight.
  Constraints: this is the riskiest item, since the order of creates before the writes that need them must hold
  (PROTOCOL.md §Server restore, step 2). A row that leaves flight counts as waiting in the scan, not as in flight.
  An authoritative restore does not change. No migration.
  Done when: the new tests fail on the old code and pass; the `koloda` and `koloda-sync` tests, 600 random histories of each
  test (`crates/koloda-sync/README.md`), `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Send a push again at the schema a restored space takes (body: `Escapes: 1832b305`)
  Depends on: none

- [ ] 4. Limit the size of an entry (REPO-12, first half; assumes question 2 as recommended)
  Goal: an entry whose content could not sync is refused when it is added or edited, with a message the user can act on.
  - A limit of 500,000 bytes on the content's stored JSON, and of 200 different linked files, checked in
    `validate_entry_content` (`crates/koloda/src/domain/entries.rs:151`) and its twin in `libs/srs/src/lib/entries.ts`.
    Each has its own error code, a message in `libs/app/src/lib/error.ts`, and an English and a Russian text.
  - ENTRIES.md §Content states both limits.
  - Tests: shared cases in `crates/koloda/tests/cases/entries.json` at and just past each limit, with text outside ASCII.
    One Rust test seals the largest entry the limits allow, so the limits and the envelope cannot drift apart.
  Constraints: a batch add reports the error on its own entry and saves the others, as for any invalid entry.
  An entry already past a limit still opens, and can be saved once it is shorter.
  Done when: the new tests fail on the old code and pass; the `koloda`, `srs`, and `db-sqlite` tests, `bun run check:i18n`,
  `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Limit the size of an entry
  Depends on: none

- [ ] 5. Name an entry that is too large before sync starts (REPO-12, second half; assumes question 2 as recommended)
  Goal: an entry saved before item 4 cannot stop sync without the user knowing which one it is.
  - Creating a space checks the entries before it calls the server, and Add checks them before its probe.
    The first one past a limit of item 4 fails the call with an error that shows the start of the entry's text.
    Nothing has changed then, and the user can shorten the entry and try again. Replace does not check.
  - On a device already stuck, the stop's details show the same text instead of the envelope's size.
    Shortening the entry then lets the backfill go on.
  - PROTOCOL.md §Backfill and SYNC.md §Creating a Space and §Add or Replace say so.
    The REPO-12 entry leaves `tasks/DEFERRED.md`.
  - Tests in `spaces_tests.rs`, `import_tests.rs`, and `backfill_tests.rs`: creating and Add refuse, name the entry, and
    work once it is shorter; a stuck backfill goes on once it is shorter, and the space gets the short entry.
  Constraints: the check reads sizes in SQL and does not load every entry. The entry's text goes to the screen only, not
  to the server.
  Done when: the new tests fail on the old code and pass; the `koloda`, `koloda-sync`, `koloda-host`, and `settings-react`
  tests, `bun run check:i18n`, `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Name an entry that is too large before sync starts (body: `Escapes: 1a54b761`)
  Depends on: 4

- [ ] 6. Let a phone set up from another one leave its space (HOST-1)
  Goal: a secret that this phone's Keystore cannot decrypt reads as missing.
  - `KeystoreVault.get` returns null on `AEADBadTagException`, and only then: a Keystore that fails for a moment must not
    look like a missing secret. A `// WHY:` comment says how such a value gets there.
  - An attached file with no token stops with the reason that tells the user to leave the space and join it again
    (`Stop::UnknownDevice`), on every host. The text of that reason fits both causes, in English and Russian.
  - `apps/mobile/README.md` says that some phones copy the app's data to a new phone in spite of `allowBackup`, and what
    happens then. SYNC.md §When Sync Stops names the case.
  - Tests: one in `apps/mobile/src-rust/tests/`, in its own test binary, with a vault that lost its values: the phone leaves
    the space, and the AI profile is listed without its key. One in `crates/koloda-sync/tests/engine/` where such a file
    joins again beside the old device: both go on syncing, and changes made on either since the copy arrive on both.
  Constraints: leaving must not revoke the old phone, whose device id the copy shares; without a token no call can.
  The Rust test registers its vault and calls `set_test_secret_store` before any command, or AI keys go to the
  computer's real keyring. Nothing stops the transfer itself (question 1).
  Done when: the new tests pass, and those of the stop's reason fail on the old code; the `koloda-sync`, `koloda-host`, and
  mobile tests, `bun run check:i18n`, `bun run check:docs`, and `bun run check:changed` pass.
  No test here runs the Kotlin: the human builds the Android app, and a real transfer is a handoff.
  Commit: Let a phone set up from another one leave its space (body: `Escapes: f95831ff`)
  Depends on: none

- [ ] 7. Stay out of a space that was left during a fork (ENG-3)
  Goal: `switch_device` refuses a detached file unless the call is a re-attach, which passes a server URL, and changes nothing.
  - The fork then ends as detached and revokes the device it just made, as far as the server answers.
  - Test in `sync_switch_integration_tests.rs`: a fork's switch leaves a detached file detached; a re-attach works as now.
  Constraints: `detach` does not take the cycle lock, since leaving would then wait for a long download.
  Done when: the new test fails on the old code and passes; the `koloda` and `koloda-sync` tests and
  `bun run check:changed` pass.
  Commit: Stay out of a space that was left during a fork (body: `Escapes: 725db8b9`)
  Depends on: none

- [ ] 8. Pin the sync request limits to their numbers (PROTO-2)
  Goal: one test in `crates/koloda-sync-proto` compares each limit in `transport.rs` with a literal.
  - It covers the body, expansion, name, hint, push, receipt, known and missing id, page, attachment, and chunk limits.
    A limit that PROTOCOL.md does not state is added there.
  Constraints: no limit changes.
  Done when: the test passes and fails when a limit is changed; `bun run check:docs` and `bun run check:changed` pass.
  Commit: Pin the sync request limits to their numbers
  Depends on: none

- [ ] 9. Drop the versions only a lease kept when restoring (SRV-1)
  Goal: a restored space holds only versions that a head names.
  - Before `restore.rs` deletes the leases, it deletes what only they kept, with the statement `end_lease` uses.
  - Test in `restore_tests.rs`: a backup made during a first download, with one version replaced meanwhile, restores to no
    lease and no version without a head.
  Constraints: a space restored earlier is not repaired; its extra versions cost only room.
  Done when: the new test fails on the old code and passes; the `koloda-server` tests and `bun run check:changed` pass.
  Commit: Drop the versions only a lease kept when restoring (body: `Escapes: 30adbcf0`)
  Depends on: none

- [ ] 10. Go on past a file the server cannot delete (SRV-2)
  Goal: one file that cannot be deleted, or one space that fails, does not stop the collection of the others.
  - `collect` tries every file and then reports the ones that failed. `collect_garbage` goes through every space and then
    returns the first error, so the hourly run still logs it.
  - Test in `attachments_tests.rs`: with a directory in the place of one file, the other files go, and the next space is
    collected.
  Constraints: rows still go before files.
  Done when: the new test fails on the old code and passes; the `koloda-server` tests and `bun run check:changed` pass.
  Commit: Go on past a file the server cannot delete (body: `Escapes: 31f89c91`)
  Depends on: none

## Outcome


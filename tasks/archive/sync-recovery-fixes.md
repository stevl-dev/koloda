# Sync recovery fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync/README.md, agents/RUST.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/specs/SYNC.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Stop sync from losing or splitting data when a device recovers: when it is paired again, when its file goes back to an
older copy, when the operator restores the server, or when a schema raise falls between these.

- REPO-4 to REPO-10 come from the audit report `tmp/audits/sync-repo.md`, which audited `3d155595` on 23 December 2026.
  `sync-data-loss-fixes` fixed that report's Must-fix findings.
- Triage ran the report's tests at `b9b9dadb`, where this task branches: all nine for these findings still fail.
- Triage also tried every fix below in a scratch copy (§Trial).
  Item 1 replaces four of the report's fixes with one rule (question 1).
- Line numbers below are at `b9b9dadb`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a device that is paired again, or whose file was restored from a backup, sends its unsent changes, and none of them
  replaces a newer change made elsewhere (question 1);
- a card added to a deck that waits for room or for an app update reaches the other devices after a new pairing;
- after a server restore, deck moves and tags reach the space again, and a deck the restore brings back reaches every
  device;
- the devices agree on a card's progress after a reset on one and a later grade on another.

## Scope

In: the findings below.
Out:

- REPO-11 and REPO-12: they stop sync with an error and lose nothing.
  REPO-11 also needs more than the report's fix: a row taken out of flight whose seq the backup already holds reads as
  another copy's push, and the file forks;
- REPO-15 and REPO-16, the skipped half of REPO-19 (`tasks/DEFERRED.md`), and the three sibling reports (engine,
  protocol, server). They stay in the reports until they are triaged;
- devices that already differ: nothing records the lost value.
  An entry, deck, or template that differs arrives everywhere with its next edit;
- the server and the wire format: no fix changes them;
- the random-history test, which is a handoff in `tasks/DEFERRED.md`. This task runs it from the untracked file again.

### Should-fix

- REPO-4. Spec violation, Should-fix: a heal silently skips writes the restored space cannot take yet.
  Decision: fixed by item 5.
  - A space is raised so that it takes deck parents or tags, users move decks, and the operator restores a backup from
    before the raise. After the next raise the moves are still gone from the space: the devices that had them show them,
    and a device that joins later does not.
  - The scan skips a group the space does not write (`heal.rs:757`). Its comment says the write waits in `sync_held`,
    but an accepted write left `sync_held` when the first raise sent it.
  - PROTOCOL.md §Server restore, step 2: the scan enqueues every register above its sender's cutoff.
  - Introduced by `1832b305`.
- REPO-5. Spec violation, Should-fix: a re-stamped card reset wipes a later grade everywhere except on its own device.
  Decision: fixed by item 1 for a device switch and by item 2 for a clock correction.
  - A resets a card offline, B grades it later, and A pulls the grade, which wins on A. A is then paired again, and its
    reset takes the current time, above the grade. Every other device drops the grade and its review, and A keeps both.
  - `restamp_cohort` moves the `reset` register but does not cut off reviews again at the new stamp (`restamp.rs:89`).
  - The report found the clock half by reading. Triage reproduced it: the review survives on A and dies on B.
  - Introduced by `fe9df4f2`.
- REPO-6. Risk, Should-fix: after a re-attach, a new card in a held deck never leaves the device.
  Decision: fixed by item 4.
  - A deck waits in `sync_held`, for room or for an app update. The device is paired again, and the user adds a card to
    that deck. The card goes out first, comes back `existence`, and is dropped, so the others get the deck without it.
  - The server remembers held creates per sender, and a switch gives the file a new sender. The held rows stay behind
    (`switch.rs:156`; PROTOCOL.md §Behind its own record, step 4, asks for that).
  - A fork does the same. Introduced by `414c150d`.
- REPO-7. Risk, Should-fix: tags or a deck move that wait for a raise are lost after a re-attach.
  Decision: fixed by item 1.
  - On a space that does not take tags yet, the user adds an entry, tags it, and pairs the device again. After the raise
    the tags are sent and `applied`, but no other device shows them.
  - The tags' commit has only a waiting row in `sync_held`, so the switch deletes its cohort row (`switch.rs:141`). The
    entry's create then takes the current time and the tags do not, so the create's floor is above them.
  - Introduced by `1832b305`.
- REPO-8. Risk, Should-fix: after a raise, a file restored from a backup undoes other devices' later edits.
  Decision: the first form is fixed by item 1, the second by item 3.
  - A sends a deck rename, and B renames the deck again. The operator raises `decks`, and A's file goes back to a copy
    from before it sent the rename. A's old rename then wins on every device.
  - The restored file seals its waiting rows again at the raised schema (`outbox.rs:503`), so their digests no longer
    match the receipts (`switch.rs:101`). It takes accepted writes for unsent ones and gives them the current time.
  - Second form: only some rows of a commit match. A card held for room goes ahead of its entry and is dropped.
  - Introduced by `1832b305`.
- REPO-9. Risk, Should-fix: a device that pairs again after a restore keeps or spreads an old version.
  Decision: fixed by item 1.
  - B joins after the backup and adds a template, and the reply to that push is lost. A receives the template and
    renames it. The server is restored, so B pairs again. B never takes A's rename, and if B syncs first, the space
    loses it too.
  - The restored space does not know B's old id, so B gives its template the current time. A create carries the floors
    of its fields, so B's floors are then above A's rename. A device that holds the template ignores the later create.
  - The report left one case open: a rolled-back file that forks after a restore cannot tell that others hold its
    create. Triage reproduced it, and item 1 fixes it too: B's file goes back to a copy that still has the template
    unsent, and B's heal after the restore had sent it again at a new seq.
  - Introduced by `794a7a41`.
- REPO-10. Risk, Should-fix: what a restore brings back never reaches a device that joined after its deletion.
  Decision: fixed by item 6.
  - A deck is deleted, a laptop joins, and the server is restored to a backup from before the deletion. A device that
    joins now gets the deck. The laptop never does, until a device that saw the deletion syncs and sends it again.
  - The laptop's bootstrap skipped the deck, and a restore only lowers its cursors to the restored heads
    (`heal.rs:148`).
  - The report names only the `hot` cursor. The deck's reviews are in `cold`, so both have to go back to 0.
  - Introduced by `5e4e55a8`.
- REPO-13. Risk, Should-fix: an image is never uploaded when its push lost the reply before a re-attach.
  Decision: fixed by item 7, per question 2.
  - A card with an image is sent, the reply is lost, and the device is paired again. The other devices get the card but
    never the image: the list of images the server lacks travels only in the push reply, and the switch settles rows
    from receipts, which do not carry it. Introduced by `414c150d`.

### Later

- REPO-20. Product decision, Later: old unsent writes win when a file forks or pairs again.
  Decision: unsent writes keep their time, per question 1; item 1.
  - An edit made in January on a device that was removed beats another device's edit from March once the file is paired
    again in April. On a device that was only offline, the March edit wins.

## Trial

Triage tried the fixes in a scratch copy of `b9b9dadb`, against the report's tests, its random-history test (three
devices, random edits and faults, the real server), and the existing sync suites.
"Every fault" mixes lost replies, crashes, copied files, re-attaches, restores, full spaces, raises, and collections.

| Build | Histories | Seeds | Result |
| --- | --- | --- | --- |
| `b9b9dadb`, every fault: do the devices agree? | 540 | 5001–5180, 6001–6360 | 16 do not |
| Items 1 to 6, a switch gives the current time as today | 360 | 6001–6360 | 1 does not |
| Items 1 to 6, a switch keeps the exact time | 900 | 5001–5180, 6001–6360, 7001–7360 | 1 does not |
| Items 1 to 6, as planned | 900 | 5001–5540, 6001–6360 | all agree |
| All fixes switched off, re-attaches: does the user's latest write win? | 180 | 1–60, 101–220 | 10 lose it |
| Items 1 to 6, as planned: the same question | 180 | 1–180 | none lose it |
| Items 1 to 6, as planned: restores, and common faults | 150 | 101–175 each | all agree |

- Row 3 failed on a tie, in 4 of 10 repeats of seed 6213. A deck's create had reached the space from another copy of the
  file, and its waiting move had the same time under the new id, so the device id decided. With item 1's rule, 0 of 10
  do.
- All nine tests of the report for REPO-4 to REPO-10 pass, and so does REPO-13's with item 7.
  Its tests for ENG-1, ENG-2, REPO-11, and REPO-12 fail as before.
- With one of items 3 to 6 left out, the test of its finding fails again.
- The engine's own suite passes. Two `koloda` tests fail as they should: they expect held rows to stay at a switch.

## Open questions

- [x] 1. REPO-20: which time do unsent writes get when a file takes a new device id? — The one right after the time they
  have, instead of the current time (human, 2026-12-24).
  An unsent change then wins or loses by when it was made, as on a device that was only offline.
  The new device id keeps two copies of a file apart, which is why PROTOCOL.md re-stamps at all.
  Keeping the exact time is not enough (§Trial, row 3).
  This one rule fixes REPO-7, REPO-9, and half of REPO-5 and REPO-8.
  What changes for the user: an old edit on a device that was away no longer beats a newer one made elsewhere.
  Ruling 11 stays, and §Behind its own record, step 4, says which stamp.
- [x] 2. Does REPO-13 (the lost image) join this task? — Yes, as item 7 (human, 2026-12-24).
  It is one statement in the function that items 1, 3, and 4 change.

## Plan

- [x] 1. Keep the time of unsent writes when a file changes its device id (REPO-5, REPO-7, REPO-8, REPO-9, REPO-20)
  Goal: `switch_device` no longer calls `restamp`. Each `local` cohort takes the stamp right after its own (the next raw
  HLC), under the new device id. All of them move by one step, so their order stays. `last_hlc` rises to the highest.
  - Cohorts at a reserved backfill stamp stay, as in `restamp`.
  - A cohort stays while a row of it waits in `sync_held` as `space_schema` and no push consumed a member of it.
    Both `classify` and `EMPTY_COHORT` (`mod.rs:637`) follow this. Today a commit whose sent rows were all replaced
    loses its cohort, and its waiting row then keeps the stamp of a wrong clock.
    A cohort also goes when its last waiting row is deleted with its entity.
  - Migration `V28` adds an index on `sync_held (commit_id)`, which `EMPTY_COHORT` and each cohort's move search: a full
    space can hold a whole library there (found while implementing, 2026-12-24).
  - Engine tests in `reattach_tests.rs`: tags made before a raise survive a re-attach; a reset that lost to a later
    grade ends the same everywhere after one; an older offline edit loses to a newer one after one.
  - Engine tests in `restore_tests.rs`: a rename survives a device that pairs again after a restore, in both sync
    orders, and a rolled-back file that forks after one.
  - Engine test in `fork_tests.rs`: a rename that was sent before a raise stays older after a roll-back.
  - Integration tests: a switch moves each `local` cohort by one step and keeps the order (`sync_switch_…`); a waiting
    move leaves a wrong clock's stamp after its commit's title was replaced (`sync_restamp_…`).
  - PROTOCOL.md: §Behind its own record, steps 2 and 4, §Cohorts, §Re-attach, §Schema versions, and conformance cases.
    The sync README's Device switch and Re-stamp sections, and one sentence in `docs/specs/SYNC.md` (Join): a change
    made while the device was out of the space does not replace a newer one.
  Constraints: `restamp_local_cohorts` still gives the current time after a clock correction and after `stamp_ahead`.
  Known limit: another device whose clock is behind may edit a row within that gap of its create, and take the very
  stamp a switch then gives the create. The device ids decide that tie.
  Done when: the new engine tests fail on the old code and pass; `cargo test -p koloda --test integration sync`,
  `cargo test -p koloda-sync`, `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Keep the time of unsent writes when a file changes its device id (body: `Escapes: fe9df4f2`,
  `Escapes: 794a7a41`, `Escapes: 1832b305`)
  Depends on: none

- [x] 2. Leave a reset that already lost to a grade at its old stamp (REPO-5)
  Goal: `restamp_cohort` skips a pending `cards.reset` whose card's `scheduling` register is above it, unless a `local`
  cohort holds that register: the device's own later grade moves along and still beats the reset.
  - It matches by the envelope's own stamp, since a skipped reset no longer has its cohort's.
  - Tests in `sync_restamp_integration_tests.rs`: a reset that lost to a pulled grade keeps the review on both devices
    after a re-stamp; a reset with a later local grade moves, and the grade still wins.
  - PROTOCOL.md §Cohorts and §Reset progress name the exception to "every pending member".
  Constraints: the other members of the cohort move as today.
  Done when: the first test fails on the old code and passes; the checks of item 1 pass.
  Commit: Leave a reset that lost to a later grade at its old stamp (body: `Escapes: fe9df4f2`)
  Depends on: none

- [x] 3. Recognize an accepted write that a raise sealed again (REPO-8)
  Goal: `settle_accepted` compares a receipt's digest with the row as it is, and with the row sealed at each schema from
  its group's first one to this app's highest.
  - Engine test in `fork_tests.rs`: a card held for room before a raise reaches the space from a rolled-back file.
  - PROTOCOL.md §Behind its own record, step 1.
  Constraints: a group has no form below its first schema (`tags` at `entries` 1). Sealing it there fails the switch,
  and sync stops, as the trial's first version did.
  Done when: the test fails on the old code and passes; the checks of item 1 pass.
  Commit: Match a receipt with a write that a raise sealed again (body: `Escapes: 1832b305`)
  Depends on: none

- [x] 4. Send held writes again under a new device id (REPO-6)
  Goal: after it settled the receipts, `switch_device` takes every row out of flight and puts the rows held for `quota`,
  `dependency`, and `schema` back through `outbox::requeue`, ahead of the pending ones. The space holds them again for
  the new sender if it still has to, and then also holds what names them.
  - Creates go first, in backfill order, then updates, then deletes, each in seq order. Seq order alone is not enough:
    after a raise, an entry's create can be held at a later seq than its card's.
  - Rows held as `space_schema` or `fenced` stay.
  - Engine test in `reattach_tests.rs`: a deck held for an app update, with one card from before the re-attach and one
    from after, arrives whole once the hold clears.
  - `sync_switch_integration_tests.rs`: `registers_and_origins_follow_the_new_sender_and_held_rows_stay` and
    `a_write_after_a_switch_never_meets_a_held_writes_seq` expect the held rows back in the outbox.
  - PROTOCOL.md §Behind its own record, step 4, a conformance case, and the sync README's Device switch section.
  Constraints: a held row keeps its stamp and its `fixed` cohort. Item 3 comes first: without it, a held card whose
  entry the receipts miss would go out ahead of that entry.
  Done when: the engine test fails on the old code and passes; the checks of item 1 pass.
  Commit: Send held writes again under a new device id (body: `Escapes: 414c150d`)
  Depends on: 3

- [x] 5. Hold what a restored space cannot take yet (REPO-4)
  Goal: for a group that the space does not write, the heal scan puts the write into `sync_held` as `space_schema`,
  sealed at this app's schema with its stored stamp, unless a waiting row for that group is already there. The next
  raise sends it. The register takes this device and the new seq, as for any re-pushed write.
  - Engine test in `restore_tests.rs`: a deck move accepted after a raise survives a restore from before it.
  - `sync_heal_integration_tests.rs`: a scan that runs twice holds one row per group.
  - PROTOCOL.md §Server restore, step 2, §Schema versions, a conformance case, and the sync README's Heal section.
  Constraints: held rows count toward the batch's envelope budget, since they may join one cohort later.
  Done when: the engine test fails on the old code and passes; the checks of item 1 pass.
  Commit: Hold a write that a restored space cannot take yet (body: `Escapes: 1832b305`)
  Depends on: none

- [x] 6. Pull everything again when a restore predates the last bootstrap (REPO-10)
  Goal: `sync_state` records the `hot` head of the snapshot that the last bootstrap or re-bootstrap finished on.
  `begin_heal` sets both cursors to 0 when the restored `hot` head is below it, and clears the record.
  - Migration `V29`: the new column, set to `cursor_hot` for existing files. Which of them bootstrapped is not known, so
    one may pull once more than it needs. The schema inventory follows (`agents/DB.md`); no product type changes.
  - `finish_bootstrap` and `finish_rebase` write it in their own transaction.
  - Engine test in `restore_tests.rs`: a deck with a graded card, deleted before a laptop joined, comes back to the
    laptop with its review after a restore.
  - Integration test: a restore at or above the recorded head only lowers the cursors.
  - PROTOCOL.md §Server restore, step 1, §Client state, a conformance case, and the sync README's Heal section.
  Constraints: once the space has collected tombstones, a cursor of 0 is below its horizon, so the device downloads the
  whole space again. That is rare: only a device that joined after the backup was made does it.
  Done when: the engine test fails on the old code and passes; `bunx nx test @koloda/db-sqlite` and the checks of item 1
  pass.
  Commit: Pull everything again when a restore predates the last bootstrap (body: `Escapes: 5e4e55a8`)
  Depends on: none

- [x] 7. Look for missing images after a device switch (REPO-13)
  Goal: when a receipt settled a row, `switch_device` sets `is_checking_attachments`, the check that a restore already
  asks for. The next cycle then finds and uploads the images the server lacks.
  - Engine test in `reattach_tests.rs`: an image whose push lost its reply before a re-attach reaches the other device.
  - PROTOCOL.md §Upload and §Client state (the check is no longer only a restore's).
  Constraints: none.
  Done when: the test fails on the old code and passes; the checks of item 1 pass.
  Commit: Look for missing images after a device switch (body: `Escapes: 414c150d`)
  Depends on: none

After the last item, the random histories run again on the final code, with the seeds of §Trial.
The Archive commit updates the handoff on that test in `tasks/DEFERRED.md`, which says that 16 of 540 seeds fail.

## Outcome

All eight findings and question 1 are fixed.

- A file that takes a new device id gives each unsent commit the stamp right after its own, instead of the current time.
  An unsent change then wins or loses by when it was made.
- A reset that lost to a later grade stays below that grade, after a new device id and after a clock correction.
- A receipt matches a write that a raise sealed again, so a restored file knows what was accepted.
- Writes the space held go out again under the new id, creates first, so a held deck arrives with all its cards.
- After a restore from before a raise, deck moves and tags wait for the next raise instead of being skipped.
- A device that bootstrapped after the restored backup was made pulls everything again.
- A new device id also checks for images the server lacks.
- PROTOCOL.md, the sync README, and `docs/specs/SYNC.md` (joining a space again) describe the rules.

The task added two migrations: `V28`, an index on `sync_held (commit_id)`, which the plan did not have at first, and
`V29`, the `hot` head of the last bootstrap.
An existing file does not know whether it bootstrapped, so it may pull everything once more than needed at its next
restore.

Checks: `bun run check:changed` passed on the tip before Archive.
Each item has a test that fails without it.
All of the report's tests for these findings pass; its tests for REPO-11, REPO-12, ENG-1, and ENG-2 fail as before.
At `22fdf6d4`, the last commit that changes behavior, 1,236 random histories all pass: 900 with every fault (seeds
5001–5540, 6001–6360), 180 with re-attaches (1–180), and 78 each with restores and with common faults (101–178).

No app ran.
`tasks/DEFERRED.md` has the device checks, REPO-11, REPO-12, and a rare tie that item 1's rule leaves; its entry on the
random-history test now says that no seed fails.

Spec: docs/specs/SYNC.md
Review: not run
Change rounds: 0

# Sync data loss fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync/README.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Stop sync from dropping a user's later change without an error, in three cases: after a deleted preset or template,
after an offline edit of a deleted preset, and after a server restore.

- REPO-1 to REPO-3, REPO-14, REPO-17, and REPO-19 come from the audit report `tmp/audits/sync-repo.md`.
  It audited `3d155595` on 23 December 2026; no crate has changed since.
- Triage read the cited code at `7e9b8646`, where this task branches, and ran the report's tests there: the four
  findings it reproduced (REPO-1, REPO-2, REPO-3, and REPO-14) still fail.
- Triage also tried every fix below in a scratch copy (§Trial).
  Two of them differ from the report's: REPO-2, whose fix the report had not tried, and REPO-1.
- Line numbers below are at `7e9b8646`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a deck, or a learning default, that the user moved after a preset or template was deleted stays where they put it, and
  later grades stay, also when a device that was offline all along comes back;
- an offline edit of a preset that another device deleted leaves its decks on the successor the user picked;
- after the operator restores a backup, an entry or preset added and then edited while the server was down arrives on
  the other devices with the edit;
- two edits waiting during a large re-push do not give the file a new device id.

## Scope

In: every finding below.
Out:

- the report's other findings, which stay in the report until they are triaged.
  REPO-4 to REPO-10 also lose or split data, but need a fork, a re-attach, a restore, or a schema raise at a bad moment;
- the findings of the three sibling reports (engine, protocol, server);
- devices that already differ, and choices already lost: nothing records the lost value.
  An entry that differs arrives everywhere with its next edit;
- the server: no fix changes it or the wire format.
  A device that still runs the old app can still overwrite a later choice, until it is updated.

### Must-fix

- REPO-2. Spec violation, Must-fix: the repair of a pointer to a deleted algorithm or template overwrites a choice the
  user made later, and can undo grades.
  Decision: fixed by item 1, per question 1.
  - X deletes a deck's algorithm, later picks another one for the deck, and studies its cards. Y was offline all along.
    When Y syncs, the deck moves back to the delete's successor on both devices, and a replay of the older reviews
    replaces X's newer grades. A deck's template and the learning defaults behave the same.
  - The server keeps only the newest pointer, so X's later choice sits after the tombstone in the log. A pulled tombstone
    sweeps the pointers in its own page (`crates/koloda/src/repo/sync/apply.rs:992-994`, `repair.rs:69-117`), and so does
    a pointer that arrives naming a dead row (`apply.rs:420-423`).
  - The sweep captures the repair as a new write with the current time, which beats the choice not pulled yet. For an
    algorithm it also publishes the replayed schedule of every card in the deck (`repair.rs:226-234`).
  - PROTOCOL.md §Existence and order (`:366`) says that repair must not publish until catch-up. A sweep never waited.
  - With no fault at all, 10 of 200 random histories lost the user's latest choice to a repair (the report: 110 of 3,500).
    REPO-3 has a share in these.
  - The pointer half is from `2fc7809c`, the replayed grades from `ca6916bf`.
- REPO-3. Spec violation, Must-fix: an offline edit of a deleted algorithm moves its decks to the wrong one.
  Decision: fixed by item 2.
  - Y renames an algorithm offline while X deletes it and names a successor. Both devices end with the deck on the
    algorithm with the lowest id, and a replay replaces a grade X made after the delete.
  - The server answers Y's edit with `fenced`. Settling that deletes the algorithm at once and names no successor
    (`outbox.rs:240-248`), though the tombstone that names one is still to be pulled.
  - PROTOCOL.md §Push outcomes asks for that immediate delete, so the text changes too.
  - Introduced by `288a2392`.
- REPO-1. Spec violation, Must-fix: after a heal restore, an edit made while the server was down is lost on every other
  device.
  Decision: fixed by item 3.
  - A device adds an entry and then edits it, both unsent, and the operator restores a backup in heal mode. The device
    keeps the edit, every other device keeps the first draft for good, and nothing is left to send. A new algorithm that
    is then renamed loses the new name the same way.
  - The re-push scan moves a waiting commit to the outbox's tail each time it meets one of its rows (`heal.rs:752-753`,
    `:817-846`). It meets the entry in the Entries step and the entry's card in the Cards step, so the create moves twice
    and the edit once. The edit then goes out before the create, comes back `existence`, and is dropped.
  - PROTOCOL.md §Server restore, step 2: a device "never gets `existence` for its own re-push".
  - With restores and no other fault, 16 of 200 random histories ended with devices that disagree (the report: 118 of
    1,400).
  - For entries a regression from `e973229d`; for algorithms there since `5e4e55a8`.

### Should-fix

- REPO-14. Risk, Should-fix: two edits waiting during a large re-push make the file fork.
  Decision: fixed by item 3.
  - The scan moves a waiting edit into the middle of its own batch. A push takes a commit whole, so the batch goes out
    around the edit, with seqs on both sides of it. The edit then waits at a seq the server has passed, which reads as
    "another copy of this file pushed" (`outbox.rs:747-748`).
  - The file gets a new device id and downloads the whole space again, and the list shows one more device. No write is
    lost.
  - Introduced by `5e4e55a8`.

### Later

- REPO-17. Risk, Later: settling `fenced` can forget the successor a tombstone named.
  Decision: fixed by item 2.
  - The settlement writes its own tombstone with no successor over the one already there (`mod.rs:473-499`,
    `INSERT OR REPLACE`). By reading only.
- REPO-19. Improvement, Later: the walks that reorder the outbox are quadratic.
  Decision: the heal half is fixed by item 3; the held-release half is skipped.
  - A heal may move one large waiting commit again for each row that it re-pushes. Item 3 moves it once per batch.
  - `requeue` looks through all later rows for every pending one (`outbox.rs:575`). It matters only with thousands of
    unsent rows, was not measured, and is unrelated to the loss.

## Trial

Triage tried the fixes in a scratch copy of `7e9b8646`, against the report's tests, its random-history test (three
devices, random edits and faults, the real server), and the existing sync suites.

| Build | Histories | Result |
| --- | --- | --- |
| `7e9b8646`, no faults: does the user's latest write win? | 200 | 10 lose it |
| `7e9b8646`, heal restores | 200 | 16 disagree |
| The report's fix for REPO-2 (publish after catch-up), with items 2 and 3 | 500 | 7 lose a write |
| Items 1 to 3, first form | 1,080 | none fails |
| Items 1 to 3, as planned | 300 | none fails |
| Every fault at once, `7e9b8646` | 60 | 4 disagree |
| Every fault at once, items 1 to 3 | 60 | 1 disagrees, and also does so at `7e9b8646` |

- Rows 3 to 5 mix histories with no fault, with restores, and with lost replies, crashes, quotas, collections, and raises.
- The one history that still fails looks like REPO-7, which is out of scope: tags that wait for a raise, then a re-attach.
- The report's seven tests for the findings above pass. Its tests for other findings fail as before.
- The engine's own suite passes. One `koloda` test fails as it should: it expects the stamp that item 1 changes.

## Open questions

- [x] 1. REPO-2: which stamp does a repair take? — The one right after the pointer it replaces, and for a replayed card
  the one right after its schedule (human, 2026-12-24).
  A repair then loses to every real choice or grade made since, whenever that arrives.
  The report's idea was to keep the current time and publish only after catch-up. It needs a new column, and still beats
  a choice that another device made earlier and has not sent; it lost 7 of 500 histories.
  The rule is a new exception to PROTOCOL.md §Hybrid logical clock (one stamp per commit, never a smaller
  one), beside the one a heal batch already has.
- [x] 2. Does the random-history test go into the repository? — Yes, as its own small task after this one
  (human, 2026-12-24). It shows all three Must-fix findings, which the existing suites
  miss, but it is about 1,260 lines written for one audit and needs a cleanup and a place in the nightly run.
  Until then it exists only as an untracked file on this machine, and this task runs it from there before landing.

## Plan

- [x] 1. Let a later choice win over a pointer repair (REPO-2)
  Goal: a repair that `repair.rs` captures takes the stamp right after the write it replaces, under this device's id:
  - a swept deck pointer or learning default: right after its own register;
  - a pointer that arrives naming a dead row (`repoint`): right after the arriving stamp;
  - each card whose memory the repair replays: right after the card's own `scheduling` register;
  - a default that `repair_dangling_defaults` repairs: right after its register.
  "Right after" is the next raw HLC, whose counter carries into the wall part.
  One deck's pointer and its first 1,000 replayed cards stay one commit, and further cards go 1,000 per commit, as
  `capture_card_cohorts` splits them. Such a commit holds several stamps, as a heal batch does. Its cohort is `fixed` and
  marked consumed, with the highest of them, so neither a clock re-stamp nor a device switch moves it.
  - Tests in a new `crates/koloda-sync/tests/engine/repair_tests.rs`, against the real server, since only its compaction
    puts the later choice after the tombstone. X deletes, syncs, chooses again, and syncs, while Y stays offline; then both
    sync. Cases: a deck's algorithm with a grade made after the choice, a deck's template, and the default algorithm.
  - Tests in `sync_repair_integration_tests.rs`: a repair takes and keeps its stamps through a re-stamp and a switch; a
    choice made right after a repair beats it; an unsent deck's repair survives a switch; a placeholder is not published.
  - PROTOCOL.md: §Referents are not parents (a repair no longer "publishes like any other write"), §Existence and order
    (`:366`), §Hybrid logical clock, §Cohorts, the collision row for a repaired pointer against a grade (`:479`), a new row
    for a choice made after the delete, and a conformance case. The sync README's Remote apply section follows.
  Constraints:
  - a pointer with no register (a row not backfilled yet, a default at stamp zero) is captured as today;
  - so is a new default algorithm or template that a repair has to create;
  - so is a group of a row whose create never left this device. A re-stamp or a device switch may lift that create above
    a repair that stays, and the other devices would then drop the repair, or the grade it carries (found while
    implementing, 2026-12-24);
  - a deck still on a placeholder, whose pointer register is synthetic, is moved locally and never captured, as
    §Existence and order says of placeholders. Its author's repair arrives by itself;
  - no migration, and no change to the server or the wire format.
  Known limit: if this device chose the dead row while its clock ran more than 5 minutes ahead, and has not sent that, the
  repair waits until server time reaches the stamp (§Skew guards).
  Done when: the new engine tests fail on the old code and pass; `cargo test -p koloda --test integration sync`,
  `cargo test -p koloda-sync`, `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Let a later choice win over a pointer repair (body: `Escapes: 2fc7809c`, `Escapes: ca6916bf`)
  Depends on: none

- [x] 2. Leave a fenced algorithm or template to its tombstone (REPO-3, REPO-17)
  Goal: when a push of an algorithm or template comes back `fenced`, `settle_item` (`outbox.rs:240-248`) moves the write
  to `sync_held` with the reason `fenced`. The row, its pointers, and its fence wait for the tombstone, which names the
  successor. A `// WHY:` comment says so. The same path settles the receipts of a device switch.
  - After catch-up, `repair_after_catch_up` (before: `repair_dangling_defaults`) forgets those writes and deletes each
    row that is still there, as `fenced` did before. The tombstone does not always arrive: a re-bootstrap during a heal
    keeps the row and moves the cursor past it. The random histories found this after the item's first commit, which
    left such a template on one device for good; a second commit adds the step.
  - Test in `repair_tests.rs`: Y edits an algorithm offline and adds a deck on it, X deletes it with a successor and
    grades a card of a shared deck; both devices end on the successor with X's grade. After item 1 only the added deck
    shows the old behavior, since X's own re-point of the shared deck now wins.
  - Tests in `sync_outbox_integration_tests.rs`: a `fenced` algorithm and template keep their rows until the tombstone
    arrives, and go after catch-up without one. A test in `restore_tests.rs` covers the re-bootstrap during a heal.
  - PROTOCOL.md §Push outcomes: the table row and the `fenced` bullet name the two kinds that wait.
    The sync README's Push settlement section follows.
  Constraints: entries, cards, and decks are deleted at once, as today.
  Done when: the engine test fails on the old code and passes; the checks of item 1 pass.
  Commit: Leave a fenced algorithm or template to its tombstone (body: `Escapes: 288a2392`), and
  Delete a fenced algorithm or template whose tombstone never comes
  Depends on: 1

- [x] 3. Keep waiting writes in order during a heal (REPO-1, REPO-14, REPO-19)
  Goal: the scan notes each waiting commit that it meets, and moves once, at the end of the batch and in the same
  transaction. It moves the commits it met and every waiting commit captured after the first of them, in their order,
  behind all rows the batch wrote. `Writer::finish` does this in place of `move_cohort`, and the `moved` set goes.
  - A commit that an earlier batch re-pushed, and that is still in the outbox, stays where it is if it holds a create,
    unless the scan met it. Moved along, it would land behind a waiting write that needs that create.
    Its cohort is `fixed` and marked consumed. A released hold with a create looks the same and may stay too, since it
    already stands before the pending writes.
    A pointer repair from item 1 looks the same but holds no create, so it moves in order, behind a default algorithm
    or template that it names and that still waits (found while implementing, 2026-12-24).
  - Nothing moves when the commits to move are already the last ones.
  - Tests in `crates/koloda-sync/tests/engine/restore_tests.rs`, each with a second device and a restore from before the
    writes: an entry added and then edited; an algorithm added and then renamed; and a guard that passes today, a deck
    moved to another algorithm while a card it replays has a create the backup lacks.
  - Tests in `sync_heal_integration_tests.rs`: waiting edits met in the middle of a batch land behind it, and each
    commit's seqs have no gap; a waiting repair stays behind the new default it names.
  - PROTOCOL.md §Server restore, step 2, and the sync README's Heal section describe the move.
  Constraints:
  - moving a commit again only for its first meeting in a batch, as the report proposed, is not enough: by reading, the
    guard's waiting schedule would then go out before the card's create;
  - `a_waiting_bulk_delete_moves_once_however_many_of_its_tombstones_the_scan_meets` keeps passing;
  - `index_tests.rs` drops `IS_LAST_COHORT`; the new statement over the whole outbox runs once per batch.
  Done when: the entry, algorithm, and gap tests fail on the old code and pass; the checks of item 1 pass.
  Commit: Keep waiting writes in order during a heal (body: `Escapes: e973229d`, `Escapes: 5e4e55a8`)
  Depends on: none

## Outcome

All six findings are fixed, except the held-release half of REPO-19.

- The repair of a pointer to a deleted algorithm, template, or default takes the stamp right after the write it replaces.
  A choice or a grade made since wins on every device, whenever it arrives.
  A row whose create never left the device is repaired by an ordinary write instead.
- An algorithm or template whose push comes back `fenced` stays until its tombstone names the successor.
  If the device has caught up and no tombstone came, it is deleted as before.
- A heal moves waiting writes once per batch, whole and in their order, behind the rows the batch wrote.
  An edit no longer goes out before its create, and waiting edits no longer make the file fork.
- PROTOCOL.md and the sync README describe the three rules.

Checks: `bun run check:changed` and `bun run check:docs` passed on the tip before Archive.
Each fix has tests that fail without it.
On the new code, 248 random histories with no fault, with restores, or with common faults all pass.
With every fault at once, 16 of 540 fail, and each of those also fails at `7e9b8646`.
Most of the ones looked at lose tags after a raise and a re-attach, which looks like REPO-7, out of scope here.

No app ran, so the device checks are in `tasks/DEFERRED.md`, with the skipped half of REPO-19 and the move of the
random-history test into the repository (question 2).

Spec: none — no spec under `docs/specs/` describes this behavior; the sync rules are in PROTOCOL.md, which changed
Review: not run
Change rounds: 0

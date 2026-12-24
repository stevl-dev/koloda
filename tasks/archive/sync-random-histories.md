# Random sync histories, every night

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, crates/koloda-sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda/src/repo/sync/README.md, crates/koloda-server/README.md, agents/RUST.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md, docs/specs/SYNC.md, agents/FUNCTIONAL-SPECIFICATIONS.md
Flow: local

## Intent

Find sync bugs that nobody thought to write a test for, before a user meets them.
A test that drives three devices through random histories exists only as an untracked file on one machine.
This task brings it into the repository, runs it every night, and fixes the two bugs it still finds.

It takes up the handoff in `tasks/DEFERRED.md` from `tasks/archive/sync-data-loss-fixes.md`, question 2.

Done when:

- a nightly run on `main` tries new random histories, and a red one names the seed and the command that replays it;
- a card deleted on one device does not stay on another whose connection dropped while it sent that card;
- after a server restore, a device gets back its own cards that the restored space holds.

## Findings

Measured on 24 December 2026 with the sync code of `9c56ae91`, on a machine with 16 cores.

- New seeds still fail: 2 of 960 histories with every fault, seeds 40226 and 40269.
  Each failed again in all six repeats, so a seed is enough to replay a failure.
  Both also fail at `b9b9dadb`, from before `sync-recovery-fixes`.
  The 900 seeds that task tried all passed, so the entry in `tasks/DEFERRED.md` was too hopeful.
- Both failures leave the devices different for good: nothing is left to send, and no error shows.
  Two engine tests, written for this draft and not kept, reproduce the causes without random steps.
  - A. Seed 40226. A sends a new card and loses the reply, B deletes the card, and A is then away for 91 days.
    A keeps the card forever; without the lost reply it drops it.
    - The cleanup of a re-bootstrap keeps every create still in the outbox, "in flight or not", because "the server
      never took it" (PROTOCOL.md §Re-bootstrap, step 4; `crates/koloda/src/repo/sync/rebase.rs`, `ABSENT_BATCH`).
      The server did take this one.
      The next push is answered from its receipt, the row counts as sent, and the tombstone is behind the cursor.
  - B. Seed 40269. The space is backed up, B deletes a card that A made, and A re-bootstraps, which removes the card.
    The operator then restores the backup, and B's file is an older copy that never saw the delete.
    Every device has the card again except A. When B made the card, A gets it back.
    - `begin_heal` (`crates/koloda/src/repo/sync/heal.rs`) sets both cursors to 0, so A pulls everything again.
      A pull leaves out the caller's own writes (`crates/koloda-server/src/pull.rs`), so A's own card never comes.
    - `88cce21e` added that pull and tested it only with another device's row.
- With A and B fixed, 3 of 2,520 histories with every fault still failed: seeds 80379, 120055, and 120078 (found while
  implementing).
  - C. A new deck or entry stays without its parent or tags on some devices, for good.
    A create lays a floor for each group nobody has written, at the create's own stamp, and a write replaced that floor
    only with an equal or later stamp (`crates/koloda/src/repo/sync/apply.rs`, `beats_register`).
    A file and an older copy of it both hold the unsent create. Each is paired again, which moves the create one step up
    under a new device id, and a restored server takes the second one.
    A device that holds the create of one copy then drops the tags or the parent that the other copy sends, since they
    are older than its floor, or equal to it with a lower device id.
  - Seeds 80379 and 120055 also fail at `b9b9dadb`, and 120078 at `9c56ae91`.
    Ids are random, so a history that a tie decides fails only in some replays.
- With A, B, and C fixed, 1 of about 3,200 histories of the latest-write check failed: seed 130611, in every replay
  (found while implementing).
  - D. A change to a new deck stays on the device that made it, for good.
    A full space holds the deck. The user moves it to another algorithm, and that write is in flight when the server is
    restored from before the hold. The restored space has room, so the deck goes back to the outbox.
    The heal encodes the write in flight again and moves the waiting deck behind the batch
    (`crates/koloda/src/repo/sync/heal.rs`, `move_waiting`). The server does not know the deck, answers `existence`, and
    the scan has passed the deck by then.
  - `8f4a6108` moved the waiting writes behind the batch. Before it, the deck went first.
- The check that each user's latest write won holds with every fault but one: 0 of 1,200 histories failed.
  Before `sync-recovery-fixes`, 14 of 240 did.
  - It cannot judge a device that goes back to an older copy of its file, whose unsent edits are rightly gone:
    16 of 60 such histories failed it.
    So two mixes run: every fault with the comparison of devices, and every fault but old copies with both checks.
- One history takes about 1.4 CPU seconds. On four cores, 60 took 19 s.

## Scope

In: the test as a module of the `engine` test target, bugs A to D, the nightly job, and the guides that name
them.
Out:

- what the test cannot see. It lifts quotas and raises schemas before it compares, so it misses a sync that stops
  (REPO-11 and REPO-12 in `tasks/DEFERRED.md`). It has no images, no wrong clocks, no metered network, and no restore
  that replaces every device's data;
- devices that already differ from A or B: nothing records it, and an edit of the row does not repair it;
- the server and the wire format;
- a random-history test for other parts of the app.

## Open questions

- [x] 1. Are bugs A and B fixed here, before the nightly job starts? — yes.
  With them, about one history in 500 fails, so most nights would be red and hide a new bug.
- [x] 2. Which histories run each night? — 1,200 new ones, 600 of each mix, starting from a number made from the run's
  number, so a re-run of the same workflow run repeats them.
  That is about 6 minutes on four of this machine's cores, and an estimated 15 to 20 minutes on GitHub's runner with the
  build. The same seeds every night would only find a bug that a change brings back.
- [x] 3. Do a few histories also run in the normal engine tests, on every change? — no.
  A bug that a history finds gets its own small test there instead, which fails every time and says what broke.
- [x] 4. Does the job run when nothing changed? — on Sundays only.
  On other nights it runs when the sync crates or their dependencies changed since the commit that the previous nightly
  run tested. New histories on unchanged code still find rare bugs, but fewer each night.
- [x] 5. Is bug C fixed here, though it changes how devices merge? — yes, with its own item.
  Any write wins over a floor. A rule that only breaks ties would leave seed 120055 failing.
  Devices on an older app version keep the old rule until they update.
- [x] 6. Is bug D fixed here? — yes, with its own item. It is on `main`, and a nightly run would keep finding it.

## Plan

- [x] 1. Add random sync histories to the engine tests
  Goal: a module `tests/engine/histories/` with two ignored tests, `every_fault` and `latest_write_wins`.
  Take the code from the untracked file on this machine, and keep the order of its random draws, so that seeds 40226 and
  40269 still replay.
  - A history: one space, three devices, 60 steps from a seeded generator, through the repo functions the app calls.
    A step is a product write (algorithms, templates, decks, entries, tags, grades, resets, learning settings), a sync,
    a sync with writes during it, or a fault.
  - The faults, as percentages of the steps: lost replies 6, a crash at one of the first seven requests 5, an older copy
    of the file 5, a detach with offline writes and a re-attach 4, a backup or its restore 4, a full or freed space 5,
    a stale device and a collection 3. One schema raise comes at a random step.
    Of the syncs, 30% have writes during them.
  - Then every limit is lifted, all devices sync for 14 rounds, and two new devices join.
    Every product row and the learning settings must be the same everywhere, with nothing left in the outbox or held.
  - `latest_write_wins` leaves out older copies. It also journals every register, origin, and tombstone that a product
    write stamped, with its value for each field group. The latest write of each group must be what the space holds,
    unless its row or what it points at was deleted or reset.
    A row that a user deleted must not be in the space (added while implementing).
  - Histories run in parallel, on at most four threads: more wait on a lock of the process and take longer.
    `HISTORIES_SEED` and `HISTORIES_COUNT` pick them.
    A failure prints the test, the seed, the differences with their stamps, the step log, and the replay command.
    `HISTORIES_TRACE=<device>` adds that device's sync state after each step.
  - The crate's README describes the module and its limits (Scope, Out).
  Constraints: tests only. Split the file by concern (generator and writes, faults, checks). Drop the audit's extra
  mixes and its dumps of pushes and server tables. `Server::device_on` becomes `pub`. No new dependency.
  Done when: `bun run check:changed` passes; `every_fault` fails on seeds 40226 and 40269 and passes on 40001 to 40200;
  `latest_write_wins` passes on 11001 to 11240, and fails on some of them while `switch_device` gives unsent writes the
  current time again (a temporary edit, not committed).
  Commit: Add random sync histories to the engine tests
  Depends on: none
- [x] 2. Drop a row that another device deleted after its push reply was lost (bug A)
  Goal: before a re-bootstrap opens its lease, the file asks for the receipts of its rows in flight and settles them as
  a push reply does. A create that the server took then counts as delivered, and the cleanup removes it if it is absent.
  A row without a receipt stays in the outbox, and one the server held goes to `sync_held`, as now.
  - `pending_receipts` (`crates/koloda-sync/src/fork.rs`) and `settle_item`, which a device switch uses, already do
    both halves.
  - Asking before the lease matters: whatever the server took by then is in the snapshot, unless it was deleted.
  - Engine tests in `rebootstrap_tests.rs`: the history of bug A; and a create that never reached the server survives.
  - PROTOCOL.md §Re-bootstrap (steps 1, 4, and 5) and a conformance case; the sync README's Re-bootstrap section.
  Constraints: no wire change. A join bootstrap keeps its behavior.
  Done when: both tests pass, the first fails without the fix, seed 40226 passes, and `bun run check:changed` passes.
  The commit body carries `Escapes: 87aed558`.
  Commit: Drop a row deleted elsewhere after its push reply was lost
  Depends on: 1
- [x] 3. Bring a device's own rows back after a restore from before its last bootstrap (bug B)
  Goal: when the restored `hot` head is below `bootstrap_head_hot`, `begin_heal` opens the re-bootstrap barrier instead
  of setting the cursors to 0. A snapshot carries the device's own writes, which a pull leaves out.
  - The cleanup already keeps what the heal still has to push, and a space that has collected tombstones takes this path
    today.
  - Engine test in `restore_tests.rs`: the history of bug B, for A's own card.
    The integration test `only_a_restore_from_before_the_last_bootstrap_pulls_everything_again` changes with the rule.
  - PROTOCOL.md §Server restore, Heal steps 1 and 3, and a conformance case; the sync README's Heal section.
  Constraints: no wire change. A restore above that head still pulls from its cursors.
  Done when: the engine test passes and fails without the fix, seed 40269 passes, 960 new seeds of `every_fault` pass,
  and `bun run check:changed` passes. A new failure is reported before item 4 starts.
  The commit body carries `Escapes: 88cce21e`.
  Commit: Bring a device's own rows back after a restore
  Depends on: 1
- [x] 4. Let any write win over a create's floor (bug C, added while implementing)
  Goal: `beats_register` lets a write replace a synthetic register whatever its stamp. A register that a write made
  still needs a later stamp.
  - Integration test in `sync_updates_integration_tests.rs`: a write equal to the floor with a lower device id, and
    one older than the floor. `a_losing_content_envelope_queues_nothing` then loses to a newer edit, not to a floor.
  - PROTOCOL.md §Existence and order, apply rule step 8, and a conformance case.
  Constraints: no change to the server or to what devices send.
  Done when: the test passes and fails without the fix, the three seeds pass eight times each, 960 new seeds of
  `every_fault` pass, and `bun run check:changed` passes.
  The commit body carries `Escapes: 81614b90`.
  Commit: Let any write win over a create's floor
  Depends on: 1
- [x] 5. Send a held create before the writes that need it after a restore (bug D, added while implementing)
  Goal: when the heal's scan meets a waiting write whose cohort was sent before and still holds a create, it takes the
  write out of the outbox and encodes it again in the scan's order. Other waiting cohorts still move behind the batch.
  - Integration test in `sync_heal_integration_tests.rs`: a deck held for room, a move to another algorithm in flight,
    a restore from before both.
  - PROTOCOL.md §Server restore, Heal step 2, and a conformance case.
  Constraints: no change to the server or the wire format.
  Done when: the test passes and fails without the fix, seed 130611 passes eight times, 960 new seeds of each test pass,
  and `bun run check:changed` passes.
  The commit body carries `Escapes: 8f4a6108`.
  Commit: Send a held create before the writes that need it
  Depends on: 1
- [x] 6. Run random sync histories every night
  Goal: a job `sync-histories` in `.github/workflows/nightly.yml` runs both tests with 600 histories each.
  The first seed is the run's number times 10,000, and the job's summary lists the range and each failed seed with its
  replay command.
  - It runs when the four crates (`koloda`, `koloda-sync-proto`, `koloda-server`, `koloda-sync`), `Cargo.toml`,
    `Cargo.lock`, `rust-toolchain.toml`, or the workflow changed since the commit of the previous nightly run, on
    Sundays, and when a person starts the workflow. Otherwise it says in the summary that it skipped, and why.
    When it cannot tell what changed, it runs.
  - The job runs once, without the three attempts of the other jobs: a seed that fails once is a bug, not a flake.
  - `agents/TESTING.md` §Sync crates gets a row for the module, and what to do with a failed seed: replay it, write the
    smallest test that fails in the lowest suite that sees it, then fix it.
    A later green or skipped night does not clear it, since each night runs other histories.
  - This commit removes the handoff from `tasks/DEFERRED.md`.
    It also removes the one about an edit on a slow clock that ties with a create: item 4 settled it, since the edit
    now wins over the floor whatever the device ids.
  Constraints: the other nightly jobs and `ci.yml` stay as they are.
  Done when: the job's command passes locally with both counts and a seed that no earlier item used, a failure made on
  purpose prints a replay command that reproduces it, and `bun run check:docs` passes.
  For the human, after landing: start the Nightly workflow by hand once and read the job's summary.
  Commit: Run random sync histories every night
  Depends on: 1, 2, 3, 4, 5

## Outcome

The random histories are in the repository and run every night, and the four bugs they found are fixed.

- `crates/koloda-sync/tests/engine/histories/` holds two ignored tests, `every_fault` and `latest_write_wins`.
  The nightly job `sync-histories` runs 600 new histories of each when sync code changed since the previous nightly run,
  on Sundays, and when a person starts it.
- A. Before a re-bootstrap, a device asks for the receipts of its rows in flight, so a card that another device deleted
  no longer stays.
- B. After a restore from before its last bootstrap, a device takes a new snapshot, which carries its own rows too.
  That bootstrap waits for room in the space and for an unmetered network, as any other does.
- C. Any write wins over the floor that a create lays, so a new item gets its tags and its parent on every device.
  Devices on an older app version keep the old rule until they update.
- D. After a restore, a create released from a hold goes out before the writes that need it.
- PROTOCOL.md and both sync READMEs describe the rules, and `agents/TESTING.md` says what to do with a failed seed.

C and D were found while implementing, and the human added them to the plan.
`8f4a6108`, from `sync-data-loss-fixes`, had introduced D.
Item 4 also settled the tie between an edit on a slow clock and a create, so that entry left `tasks/DEFERRED.md`.
Devices that already differ because of these bugs are not repaired.

Checks: `bun run check:changed` passed on the tip before Archive.
Each fix has a test that fails without it.
With all four fixes, 3,120 new histories pass: 960 of each test (140001–140960), and the job's own command with 600 of
each (180000–180599).
A run before that had one failure, seed 150075, with `disk I/O error`: other files had used up the quota of `/tmp`,
where the tests keep their databases. The seed passes with room there.

The job itself has not run on GitHub yet; `tasks/DEFERRED.md` has that check.

Spec: none — the fixes make devices agree, as `docs/specs/SYNC.md` already promises; the rules are in PROTOCOL.md
Review: not run
Change rounds: 0

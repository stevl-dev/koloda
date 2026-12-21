# Recompute card memory when a card's algorithm changes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/DECKS.md, docs/specs/ALGORITHMS.md, docs/decisions/FSRS-OPTIMIZER.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/APP-ROLES.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda/src/repo/sync/README.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, apps/mobile/README.md, agents/VERIFY.md
Flow: local

## Intent

On desktop and the phone, a card whose deck comes to use another algorithm gets its memory
(stability, fast stability, difficulty) replayed from its reviews with the new algorithm's weights,
as a native save of changed weights and applying optimized weights already do.
Today it keeps memory fitted to the old algorithm's weights,
and its later grades and any reschedule build on that memory.

Done when: re-pointing a deck at another preset, or deleting a preset with decks and choosing a successor,
leaves each moved card with the memory its reviews give under the new preset's weights,
and the moved cards reach the user's other devices like a weights save's.

- From the backlog brief `tasks/backlog/algorithm-switch-memory.md`, read at `45e93b88` (`main`).
- The human split it out of `algorithms-audit-fixes` on 2026-12-21
  (`tasks/archive/algorithms-audit-fixes.md`, question 2):
  the replay is the same, but the triggers live in other areas and raise their own product questions.

### Writers of a deck's algorithm or a card's deck

Read at `45e93b88`.

- `update_deck` (`crates/koloda/src/repo/decks.rs:408-424`) writes `decks.algorithm_id` when the deck editor changes
  the algorithm, and captures `DeckAlgorithm` (`:446-455`).
- `delete_algorithm` (`crates/koloda/src/repo/algorithms.rs:599-625`) moves every deck of the deleted algorithm to the
  successor and captures `DeckAlgorithm` for each, keeping the deck's `updated_at`.
- Sync pointer repair (`crates/koloda/src/repo/sync/repair.rs:180-223`, `write_pointer`) points a deck whose
  algorithm died at the tombstone's successor, else the lowest live id, else a new default (`repair_target`, `:126`).
  It runs on the receiving device, for decks the deleting device did not hold, and captures `DeckAlgorithm`.
- Sync apply (`crates/koloda/src/repo/sync/apply.rs:805`) writes an incoming `DeckAlgorithm`.
  The originating device's own recompute would arrive with it as `cards.scheduling`, so apply itself need not replay.
- Sync heal (`crates/koloda/src/repo/sync/heal.rs:665`) re-emits the stored pointer; it changes no deck.
- Deck create (`decks.rs`, `create_payloads`) and the first-run starter (`crates/koloda/src/app/init.rs:68`)
  set the algorithm of a deck with no cards.
- A deck's parent change does not change its algorithm: each subdeck keeps its own (`docs/specs/DECKS.md:26`).
- No entry or card moves between decks.
  `docs/decisions/FIXED-CARD-PARENTS.md` (§Ruling): `entries.deck_id` and `cards.deck_id` are written only by
  creation, and `update_entry` (`crates/koloda/src/repo/entries.rs:330-388`) writes content and tags only.
  The brief's third trigger, an entry moved to a deck with another algorithm, does not exist.

### What there is to reuse

- `replay_algorithm_memories` (`crates/koloda/src/repo/algorithms.rs:295-315`) replays `algorithm_reviews`
  (`crates/koloda/src/repo/optimizer.rs:39`, every unignored review in the algorithm's decks) through
  `replay_card_memories` (`crates/koloda/src/domain/optimizer.rs:167`), and updates only cards whose memory moved
  (`IS NOT`), leaving `updated_at`.
- `capture_card_cohorts` (`algorithms.rs:318-327`) captures `cards.scheduling` in cohorts of `APPLY_COHORT_CARDS`
  (a thousand), the first cohort joining the capture that holds the trigger's own writes (PROTOCOL.md §Cohorts).
- `reschedule_algorithm_cards` (`algorithms.rs:418`) reschedules every review card of an algorithm;
  there is no reschedule scoped to one deck.
- The desktop algorithm editor refreshes `algorithms` and `cards` after a save
  (`libs/srs-react/src/lib/algorithms/algorithm.tsx:37`); the deck editor and the delete dialog do not refresh
  `cards`.
- The web demo has no Rust replay and keeps memory as it is (`docs/decisions/APP-ROLES.md`).

### Docs that say otherwise today

- `docs/specs/ALGORITHMS.md` (§What it is): pointing a deck at a different algorithm changes the parameters for later
  grades and does not rewrite existing scheduling numbers.
- `docs/specs/DECKS.md:92-93` points there for when scheduling numbers change.
- `docs/specs/ALGORITHMS.md` (§Deleting Algorithms) says nothing about memory.
- `docs/decisions/FSRS-OPTIMIZER.md` names the memory writers: apply and a native weights save.

## Scope

In:

- Replaying the memory of the cards whose deck changes algorithm, on desktop and the phone,
  in the transaction that changes it, for the triggers the open questions settle.
- Capturing the moved cards in cohorts, and the collision row for it in PROTOCOL.md (§Collision outcomes).
- Refreshing `cards` after those writes on the native shells.
- The specs, decisions, and comments that describe when memory is recomputed.

Out:

- The web demo: it has no Rust replay and keeps memory (`docs/decisions/APP-ROLES.md`).
- Moving an entry or card between decks: it does not exist (`docs/decisions/FIXED-CARD-PARENTS.md`).
  A feature that adds it replaces that ruling and brings its own recompute.
- Telling the user why a save can take a while on a large collection
  (`tasks/DEFERRED.md`, Repository, from `algorithms-audit-fixes` question 3).

## Open questions

- [x] 1. Deck editor: when the algorithm changes, does the save replay only that deck's cards,
  inside the save's transaction, without asking? — Yes (human, 2026-12-21).
- [x] 2. Does a deck re-point offer "Reschedule due dates", as the preset editor does? — No (human, 2026-12-21).
- [x] 3. Deleting a preset with a successor: replay the moved decks' cards without asking, inside the delete?
  And offer a reschedule there? — Replay without asking; no reschedule offer (human, 2026-12-21).
- [x] 4. Sync pointer repair: a device that repairs a deck to another algorithm, after a remote delete it applied,
  is the only one that knows the deck moved. Replay there, inside sync apply, or leave the memory and document it?
  — Replay inside apply and capture the cards in cohorts, like the other triggers (human, 2026-12-21).
- [x] 5. Collision rows in PROTOCOL.md (§Collision outcomes):
  a deck re-pointed on A while B grades one of its cards offline (as the apply row: the later stamp wins
  `cards.scheduling`, B's review is kept);
  a deck re-pointed on A while B saves new weights for the new algorithm (A replays with the old weights;
  B's replay misses the deck it did not yet see pointing there).
  Accept and document both? — Accept both; the cards settle at the next weights save or apply (human, 2026-12-21).

## Plan

- [x] 1. Recompute card memory when a deck moves to another algorithm
  Goal: On desktop and the phone, `update_deck` (`crates/koloda/src/repo/decks.rs`) replays the memory of the
  deck's own cards with the new algorithm's weights when `algorithm_changed`, inside the save's transaction,
  without asking (questions 1 and 2).
  Subdecks keep their own algorithm, so only cards with `cards.deck_id` equal to the deck move.
  Give `replay_algorithm_memories` (`crates/koloda/src/repo/algorithms.rs:295`) a deck-scoped sibling that replays
  one deck's unignored reviews (a query beside `algorithm_reviews`, `crates/koloda/src/repo/optimizer.rs:39`),
  sharing the `IS NOT` update loop, so the replay stays one rule.
  Capture the moved cards with `capture_card_cohorts` (`algorithms.rs:318`), the deck's own groups in the first
  cohort (PROTOCOL.md §Cohorts); make the two helpers `pub(crate)` where `decks.rs` needs them.
  A save that changes anything but the algorithm writes no card.
  On both native shells the deck editor save refreshes `cards` as well as `decks`
  (`libs/srs-react/src/lib/decks/deck-details.tsx:23`, `apps/mobile/src/components/deck-details.tsx:53`),
  as the preset editor does (`libs/srs-react/src/lib/algorithms/algorithm.tsx:37`); follow
  `docs/decisions/CACHE-REFRESH.md`.
  Mark in a comment on `update_deck` that the TS twin (`libs/db-sqlite`) does not replay, and why
  (the web demo has no replay; `docs/decisions/APP-ROLES.md`).
  Docs: ALGORITHMS.md §What it is says pointing a deck at another algorithm on desktop and the phone recomputes the
  memory of its cards, and the web's does not; DECKS.md (§Editing Decks, `:92-93`) says the same where it points there;
  FSRS-OPTIMIZER.md's memory bullet and §Applies when name `update_deck`; TS-RUST-DOMAIN-MIRRORING.md's FSRS
  scheduling row names the re-point.
  Per question 5, add PROTOCOL.md §Collision outcomes rows: re-point a deck on A while B grades one of its cards
  offline (the later stamp wins `cards.scheduling`, B's review is kept); re-point a deck on A while B saves new
  weights for its new algorithm (A's replay used the old weights and B's missed the deck; the cards settle at the
  next weights save or apply).
  Run `bun run gen:help`.
  Constraints: Rust repo and its tests, the two cache-key lists, and the docs named; no change to the web's
  `libs/db-sqlite` save.
  Done when: integration tests in `crates/koloda/tests/integration/decks_integration_tests.rs` (and
  `decks_sync_integration_tests.rs` for capture) show a re-point storing the replayed memory, capturing each moved
  card once with the deck's groups in the first cohort, a subdeck's cards keeping their memory, a save of title,
  notes, template, or parent writing no card, and a card whose history does not start at New keeping its memory;
  `bun run check:changed` passes.
  Commit: Recompute card memory when a deck moves to another algorithm
  Depends on: none

- [x] 2. Recompute card memory when a deleted algorithm's decks move to its successor
  Goal: On desktop and the phone, `delete_algorithm` (`crates/koloda/src/repo/algorithms.rs:599-625`) replays the
  memory of the reassigned decks' cards with the successor's weights inside the delete, without asking and with no
  reschedule offer (question 3), using item 1's deck-scoped replay.
  Capture the moved cards in cohorts; the first joins the capture that holds the `DeckAlgorithm` writes and the
  delete.
  On both native shells the delete refreshes `cards` as well as `algorithms` and `decks`
  (`libs/srs-react/src/lib/algorithms/delete-algorithm.tsx:25`, `apps/mobile/src/components/delete-preset.tsx:24`).
  Docs: ALGORITHMS.md §Deleting Algorithms says the moved decks' cards get the successor's memory on desktop and the
  phone; FSRS-OPTIMIZER.md names `delete_algorithm`; extend item 1's offline-grade collision row to a delete with a
  successor.
  Run `bun run gen:help`.
  Constraints: Rust repo and its tests, the two cache-key lists, and the docs named.
  Done when: tests in `crates/koloda/tests/integration/algorithms_integration_tests.rs` and
  `algorithms_sync_integration_tests.rs` show a delete with a successor storing the replayed memory and capturing
  the moved cards in cohorts, and a delete of an algorithm with no decks writing no card;
  `bun run check:changed` passes.
  Commit: Recompute card memory when a deleted algorithm's decks move to its successor
  Depends on: 1

- [x] 3. Recompute card memory when sync repairs a deck to another algorithm
  Goal: When sync apply repairs a deck's algorithm pointer (`write_pointer` in
  `crates/koloda/src/repo/sync/repair.rs:180`, reached from `sweep_pointers` on an applied algorithm delete and from
  `repoint` on an incoming pointer to a dead algorithm), the repairing device replays the deck's cards with the
  target's weights in the same transaction and captures them in cohorts, as a local write (question 4).
  A deck the repair creates as a placeholder (`insert_deck`, `crates/koloda/src/repo/sync/apply.rs:618`) has no
  cards and needs no replay.
  Mark `Kind::Cards` in `Changed` when a card moves, so the shells refresh it.
  Applying an incoming `DeckAlgorithm` that names a live algorithm stays as it is: the sender's replay arrives as
  `cards.scheduling`.
  Docs: PROTOCOL.md (§Deletes, Referents are not parents) says a repaired algorithm pointer also republishes the
  deck's replayed cards; `crates/koloda/src/repo/sync/README.md` if it lists what a repair writes;
  extend the offline-grade collision row to a repair.
  Constraints: sync modules and their tests, and the docs named; a template pointer repair writes no card.
  Done when: tests in `crates/koloda/tests/integration/sync_repair_integration_tests.rs` show an applied algorithm
  delete repairing a deck the deleter did not hold and storing and capturing the replayed memory, an incoming
  pointer to a dead algorithm doing the same, and a template repair writing no card; `bun run check:changed` passes.
  Commit: Recompute card memory when sync repairs a deck to another algorithm
  Depends on: 1

## Outcome

On desktop and the phone, a card whose deck comes to use another algorithm gets the memory its reviews replay to
under that algorithm's weights, in the transaction that moves it.

- A deck editor save that changes the algorithm replays the deck's own cards, without asking and with no reschedule
  offer; subdecks keep their own algorithm and their cards' memory.
- Deleting an algorithm with decks replays the cards of the decks it moves to the successor, inside the delete.
- Sync pointer repair replays the cards of a deck it moves to another algorithm, inside apply, and publishes them
  after the pointers, as a local write; a template repair writes no card.
- Each trigger captures the moved cards in cohorts of a thousand, the first with the trigger's own writes, through
  the helpers `update_algorithm` and apply already used.
- The deck editors and the delete dialogs on both shells refresh `cards`.
- ALGORITHMS.md, DECKS.md, FSRS-OPTIMIZER.md, TS-RUST-DOMAIN-MIRRORING.md, PROTOCOL.md (§Referents are not
  parents, §Collision outcomes, two new rows), and the sync README say so; the web demo keeps card memory.
- The brief's third trigger, an entry moved to another deck, does not exist (`docs/decisions/FIXED-CARD-PARENTS.md`).
- Known limit, not deferred: a sender whose clock runs ahead can stamp later card cohorts above a repairing device's
  replay, so those cards keep the sender's memory until the next weights save or apply.

Checks: `bun run check:changed` passed on the tip.
No app ran; the desktop, web, and phone checks are added to their existing handoffs in `tasks/DEFERRED.md`,
as is the slow-save note for the new triggers.

Spec: docs/specs/ALGORITHMS.md, docs/specs/DECKS.md
Review: none
Change rounds: 0

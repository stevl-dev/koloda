# Recompute card memory when a card's algorithm changes

Status: draft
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

- [ ] 1. Deck editor: when the algorithm changes, does the save replay only that deck's cards,
  inside the save's transaction, without asking? — open
- [ ] 2. Does a deck re-point offer "Reschedule due dates", as the preset editor does?
  No deck-scoped reschedule exists; offering it means a new reschedule over one deck's review cards. — open
- [ ] 3. Deleting a preset with a successor: replay the moved decks' cards without asking, inside the delete?
  And offer a reschedule there? — open
- [ ] 4. Sync pointer repair: a device that repairs a deck to another algorithm, after a remote delete it applied,
  is the only one that knows the deck moved. Replay there, inside sync apply, or leave the memory and document it? — open
- [ ] 5. Collision rows in PROTOCOL.md (§Collision outcomes):
  a deck re-pointed on A while B grades one of its cards offline (as the apply row: the later stamp wins
  `cards.scheduling`, B's review is kept);
  a deck re-pointed on A while B saves new weights for the new algorithm (A replays with the old weights;
  B's replay misses the deck it did not yet see pointing there).
  Accept and document both? — open

## Plan

Written once the open questions are answered.

## Outcome

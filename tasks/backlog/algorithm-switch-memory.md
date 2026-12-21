# Recompute card memory when a card's algorithm changes

A card's memory (stability, fast stability, difficulty) is the replay of its reviews under its algorithm's weights.
After `algorithms-audit-fixes`, a native save that changes an algorithm's weights replays the memory of its cards,
as applying optimized weights already does.
A card whose algorithm changes another way keeps memory fitted to the old algorithm's weights.
Its later grades build on that memory, and a reschedule would set due dates from it.

The human split this out of `algorithms-audit-fixes` on 2026-12-21 (its Scope, Out):
the replay is the same, but the triggers live in other areas and raise their own product questions.

## Triggers

Each is a write path, on desktop and the phone, that changes which algorithm a card's deck uses:

- a deck's algorithm is edited (`update_deck`, `crates/koloda/src/repo/decks.rs`; `docs/specs/DECKS.md`);
- an algorithm is deleted and its decks move to the successor
  (`delete_algorithm`, `crates/koloda/src/repo/algorithms.rs`; `docs/specs/ALGORITHMS.md` §Deleting Algorithms);
- an entry moves to a deck with another algorithm (`update_entry`, `crates/koloda/src/repo/entries.rs`;
  `docs/specs/ENTRIES.md`, `docs/decisions/FIXED-CARD-PARENTS.md`).

Start by listing every writer of a deck's algorithm or a card's deck, in case there are more.

## Shape

- Reuse the replay helper `algorithms-audit-fixes` makes from apply's recompute: replay the moved cards' reviews with
  the new algorithm's weights, write only cards whose memory moved, and capture them in cohorts.
- The web demo has no Rust replay and keeps memory as it is (`docs/decisions/APP-ROLES.md`).

## Open questions

- Does re-pointing a deck offer to reschedule due dates, as the algorithm editor does?
- Does a delete with a successor recompute without asking?
- Does moving one entry replay just its cards, inside the move's transaction?
- The collision row in `crates/koloda-sync-proto/PROTOCOL.md` (§Collision outcomes) for an offline grade on another
  device, as for apply and a weights save.

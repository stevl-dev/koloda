# Leech detection

A leech is a card the user keeps failing.
Each lapse costs a relearning cycle, and more reviews rarely help: the card needs rewriting, splitting, or dropping.
Anki marks a card as a leech when its lapses reach a threshold, 8 by default, per preset.
It warns again every half-threshold after that, and either tags the card or tags and suspends it.

## Shape

- A leech threshold in learning settings, one global value that syncs.
  Empty or 0 turns leeches off.
- Leech status is derived, not stored: a card is a leech when its lapses reach the threshold.
  No stored flag and no card sync change.
  Resetting a card clears its lapses, so it stops being a leech.
  Changing the threshold reclassifies every card at once.
- A notice in the lesson at the grade that makes the card a leech, with actions:
  - edit the card (needs edit during a lesson, not yet a backlog item)
  - ask the assistant to rewrite it, as a card proposal the user reviews
- A "Leeches" filter in the cards table, next to the state and due filters.
  Sorting by lapses is in `cards-table-scheduling-columns`.
- A leech count on the Statistics page or the dashboard, linking to the filter.
- No database schema change: a new key in `settings.learning` JSON, mirrored in `libs/app/src/lib/settings-learning.ts`
  and `crates/koloda/src/domain/settings_learning.rs`.
- The key needs its own sync field group: each synced `settings.learning` key is one group
  (`crates/koloda-sync-proto/PROTOCOL.md` §Groups), and a key without one is saved locally and never sent.
  While no synced data exists, the group is added in place at schema 1 with its golden fixture, no schema bump,
  as task `typed-answer-diff` adds `typedAnswer`.
  After release, adding a group needs per-kind schema versions first (`PROTOCOL.md` §Schema versions).

## Waits for other work

- Suspending a leech automatically needs suspend, a new card attribute and sync field group.
  It becomes a second action option once suspend exists.

## Open questions

- Per preset, as Anki does, or global; global is the first step, since limits are already global.
- Lapses only, or FSRS signals too, such as high difficulty or stability that stays low after many reviews.
- Notice once at the threshold, or again every half-threshold as Anki does.
- Where the notice shows on the phone, and whether it interrupts grading.
- Whether the assistant reads leech status, to answer "which cards should I fix?".

# Nested decks

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/DECKS.md, docs/specs/LESSONS.md, docs/specs/STATISTICS.md, docs/specs/CARDS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, agents/ASSISTANT-MAP.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/FIXED-CARD-PARENTS.md, docs/decisions/HOST-COMMANDS.md, crates/koloda-host/README.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/I18N.md, agents/CSS.md
Flow: local

## Intent

Let decks nest under a parent deck, and study, browse, and count a subtree.
Anki decks nest (`Japanese::Vocab`), and large shared decks arrive as deep trees whose branches users study apart.
Anki import (the `anki-import` backlog item) keeps an Anki deck's place in its tree, so it needs this first.

Scheduled from the backlog brief `tasks/backlog/nested-decks.md`, read at `fcbd6ee5`; provenance only.

Done when, on desktop, web, and the phone:

- a deck can be made under a parent deck, and an existing deck can be moved under another deck or back to the root;
- the deck list and the lessons overview show a tree, with each parent's counts summed over its subtree,
  and subtrees collapse;
- studying a parent deck studies its own cards and every descendant's;
- statistics and the cards table can cover a subtree;
- deleting a parent deletes its subtree, after a confirmation that counts the decks and cards it removes;
- a move made on one device syncs to the others, and every device shows the same tree,
  even after concurrent moves form a cycle.

What the code holds at `fcbd6ee5`:

- `decks` (`crates/koloda/src/migrations/V1__init.sql`) has `id`, `title`, `algorithm_id`, `template_id`,
  `updated_at`, and `created_at`; `V2__entity_notes.sql` adds `notes`.
  There is no parent column.
- Both hosts list decks `ORDER BY created_at`: `crates/koloda/src/repo/decks.rs` and `libs/db-sqlite/src/lib/decks.ts`.
  Web keeps its own implementation of every repo in `libs/db-sqlite`, so every query change lands twice.
- Deck sync groups (`crates/koloda-sync-proto/PROTOCOL.md`, field-group table) are `create`, `title`, `notes`,
  `algorithm`, and `template`.
  `create` carries no algorithm or template; a deck create writes `create`, `algorithm`, and `template`
  in one commit.
  `DECK_SYNC_GROUPS` (`libs/srs-react/src/lib/decks/deck-rules.ts`) mirrors the editable groups for the forms.
- Lessons already filter by a set of decks: `LessonFilters` is `{ deckIds?: Deck["id"][] }`
  (`libs/srs/src/lib/lessons.ts`), read by `crates/koloda/src/repo/lessons.rs`.
  The UI passes one deck or none.
- Statistics filter by one deck: `deck_id: Option<String>` in `crates/koloda/src/domain/statistics.rs`.
- The assistant's deck tools (`list_decks`, `get_deck`, `get_deck_cards` in `libs/ai/src/lib/assistant-tools.ts`)
  name decks by title only.

## Scope

In:

- A nullable `parent_id` on decks, in both hosts' schemas and in the TS and Rust domain.
- A sync field group that carries a deck's parent, on create and on move.
- Reading the tree: cycles and orphans resolved on read, identically on every device.
- Making a subdeck, moving a deck, and the UI refusing a local move that makes a cycle.
- Subtree delete with a counting confirmation.
- Tree display with summed counts and collapsing: the desktop and web deck list, the lessons overview, and the phone.
- Subtree scope for lessons, statistics, and the cards table.
- The assistant's deck tools showing a deck's path.
- Spec updates in `docs/specs/DECKS.md`, `LESSONS.md`, `STATISTICS.md`, `CARDS.md`, and
  `ASSISTANT-DATA-ACCESS.md`, each riding with the change that makes it true.

Out:

- Anki import itself (`anki-import` backlog item); this task only gives it a tree to write into.
- Per-deck daily limits, or capping a parent's limits across its subdecks.
  Koloda's limits are global and only shape lesson defaults, so there is nothing to cap.
- Moving cards between decks: `docs/decisions/FIXED-CARD-PARENTS.md` is unchanged; decks move, cards do not.
- Inheriting a parent's preset or template after a subdeck is made.
- A manual sibling order.
- Deck descriptions (`deck-description` backlog item).

Decided in the brief, restated here so later sessions need not open it:

- A deck has a nullable `parent_id`, not a path in its title.
- Cycles and orphans are resolved when the tree is read, not when it is stored.
  Two devices can each make a valid move that merges into a cycle (A under B, B under A).
  Every device breaks a cycle the same way, for example by making the deck with the smallest id in it a root.
  A deck whose parent is gone shows as a root.
  No correcting write and no server check is needed, and every device shows the same tree.
  The UI still refuses to make a cycle locally.
- Deleting a parent deletes its subtree: one deck delete per deck, worked out on the deleting device.
  A deck another device moved under it at the same time survives as a root.
  The confirmation says how many decks and cards it deletes.
- A parent deck can hold cards of its own, as in Anki.
- Studying a parent includes all its descendants; the All-decks row is the root.
- A new subdeck starts with its parent's preset and template; nothing is inherited after that.
- Siblings are ordered by title.

## Open questions

- [ ] 1. How does the user move a deck: drag in the deck list, a parent picker in the deck form, or both?
  And how does the phone do it? — open
- [ ] 2. Which sync field group carries `parent_id`?
  A `decks` / `parent` update group, written beside `create` in the create commit as `algorithm` and `template` are,
  or a field inside `create` plus a separate move group? — open
- [ ] 3. What does a device on an older build do with envelopes of the new group,
  and does the change need a protocol version bump or a gate before a space starts using it? — open
- [ ] 4. Are lesson, statistics, and cards-table queries over a subtree a recursive SQL query,
  or a set of deck ids computed in code from the resolved tree and passed as a filter?
  Lessons already take a set (`deckIds`); statistics take one deck. — open
- [ ] 5. Should the assistant's deck tools show a deck's path, such as `Japanese › Vocab`,
  and do they also take a parent when the assistant adds a deck? — open
- [ ] 6. On a parent deck, do the Cards tab and the statistics deck filter show the whole subtree always,
  or offer a choice between this deck only and its subtree? — open
- [ ] 7. "Siblings are ordered by title" also reorders root decks, which list by creation time today.
  Is that change wanted? — open
- [ ] 8. Is a collapsed subtree remembered, and if so is it device-local or synced (`docs/decisions/STORAGE-BUCKETS.md`)?
  — open
- [ ] 9. Does the phone get full parity in this task, or a subset with the rest stated in each spec's §Mobile App?
  — open
- [ ] 10. Flow: `local` (the default) or `remote`? — open

## Plan

To be written once the open questions that change the split are answered (`agents/IMPLEMENTATION-PLAN.md`).

## Outcome


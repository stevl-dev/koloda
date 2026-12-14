# Nested decks

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/DECKS.md, docs/specs/LESSONS.md, docs/specs/STATISTICS.md, docs/specs/CARDS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, agents/ASSISTANT-MAP.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/FIXED-CARD-PARENTS.md, docs/decisions/HOST-COMMANDS.md, crates/koloda-host/README.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-sync/README.md, crates/koloda-server/README.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/I18N.md, agents/CSS.md
Flow: local

## Intent

Let decks nest under a parent deck, and study, browse, and count a subtree.
Anki decks nest (`Japanese::Vocab`), and large shared decks arrive as deep trees whose branches users study apart.
Anki import (the `anki-import` backlog item) keeps an Anki deck's place in its tree, so it needs this first.

Scheduled from the backlog brief `tasks/backlog/nested-decks.md`, read at `fcbd6ee5`; provenance only.

Done when, on desktop and web:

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
- Tree display with summed counts and collapsing: the desktop and web deck list and the lessons overview.
- Collapsed subtrees remembered per device.
- Moving a deck by dragging it in the deck list, and by a parent picker in the deck form.
- Siblings, root decks included, ordered by title instead of creation time.
- Subtree scope for lessons, statistics, and the cards table, computed by recursive SQL on both hosts.
- On a parent deck, the Cards tab and the statistics deck filter choose between this deck only and its subtree.
- The assistant's deck tools showing a deck's path, such as `Japanese › Vocab`, and taking a parent when adding a deck.
- Spec updates in `docs/specs/DECKS.md`, `LESSONS.md`, `STATISTICS.md`, `CARDS.md`, and
  `ASSISTANT-DATA-ACCESS.md`, each riding with the change that makes it true.

Out:

- Phone UI (`apps/mobile`): no tree, no moving, no subtree choice on the phone in this task.
  The phone runs the shared `crates/koloda` code, so it lists decks flat by title, and studying or deleting a
  parent covers its subtree (question 11).
  Its one UI change is a delete confirmation that counts decks as well as cards.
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
  Every device breaks a cycle the same way: the deck with the smallest id in it becomes a root.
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

- [x] 1. How does the user move a deck? — Both: drag in the deck list and a parent picker in the deck form.
  The phone is out of this task.
- [x] 2. Which sync field group carries `parent_id`? — A `decks` / `parent` update group.
  Its columns are `parent_id` and `updated_at`, in the hot lane.
  No header `parent` and no hard ref: `parent_id` is a soft reference in the payload.
  A header parent is immutable (PROTOCOL.md §Rulings, ruling 4) and would cascade deletes down the tree.
  A hard ref brings server existence checks and `repair_pointer`, which the decided read-time orphan rule replaces.
  A deck create writes `decks.parent` in the same commit only when the deck has a parent.
  A move contributes to `updated_at`, as every deck group except `create` does.
- [x] 3. What does a device on an older build do with the new group,
  and does the change need a protocol version bump or a gate? — `decks` schema 1 → 2, behind the existing gate.
  At `fcbd6ee5`: adding a group bumps the kind's schema (PROTOCOL.md §Schema versions), `decks` 1 → 2.
  Every kind is still at schema 1 and the client has one `SCHEMA` constant (`crates/koloda-sync/src/client.rs`),
  so this is the first bump: the code that writes at the space's `write_schema` while able to write newer is unbuilt.
  The server rejects an unknown group (`RegistryError::UnknownGroup`), so it upgrades first.
  Rollout: upgrade the server, then every device, then the operator raises `decks` with `koloda-server write-schema`.
  An older device then holds its pull with `update_required`, and its schema-1 deck writes come back `held { schema }`.
  Until the space writes `decks` at 2, a synced device writes every deck group at schema 1.
  Nesting still works there: a `decks.parent` write is held locally and goes out once the space is raised.
  It cannot wait in the outbox, because a later push of a skipped `sender_seq` is `seq_reused` and forks the device
  (PROTOCOL.md §Sender sequence).
  It takes the regenerate-at-the-tail path of a held row instead: same stamp and `commit_id`, a new seq.
  Web and unsynced devices are not limited.
- [x] 4. Recursive SQL or ids computed in code? — Recursive SQL.
- [x] 5. Assistant deck paths? — Yes, and the assistant can add a deck under a parent.
- [x] 6. Whole subtree or a choice? — Both: this deck only, or its subtree.
- [x] 7. Order root decks by title too? — Yes.
- [x] 8. Is a collapsed subtree remembered? — Yes, per device.
- [x] 9. Phone parity? — Not in this task.
- [x] 10. Flow? — `local`.
- [x] 11. What does the phone show of a nested library meanwhile? — It shares the desktop's behavior.
  Its Decks and Lessons tabs list decks flat by title, studying a parent covers its subtree, and deleting a parent
  deletes its subtree after a confirmation that counts decks and cards.
  `DECKS.md` and `LESSONS.md` §Mobile App say so.

## Plan

- [x] 1. Store a parent on decks and read the resolved tree on both hosts
  Goal: Add a nullable deck parent and read every deck with its resolved parent, the same way on desktop and web.
  Add `crates/koloda/src/migrations/V23__deck_parent.sql`: `ALTER TABLE decks ADD COLUMN parent_id text` with no
  foreign key, and an index `decks_parent_id_idx`.
  Storage may hold orphans and cycles; they are resolved on read.
  Update `schema-inventory.json` as `agents/DB.md` (§Schema Change Workflow) says.
  The domain gains the parent: `parentId` (nullable UUID) in `deckValidation` (`libs/srs/src/lib/decks.ts`) and
  `parent_id: Option<String>` in `crates/koloda/src/domain/decks.rs`; regenerate the host types.
  Both repos (`crates/koloda/src/repo/decks.rs`, `libs/db-sqlite/src/lib/decks.ts`) read the parent through one
  recursive CTE that resolves the tree.
  A deck's resolved parent is its stored parent, except that it is null when that parent is not a live deck,
  or when the deck is in a cycle and has the smallest id in that cycle.
  A deck that only leads into a cycle keeps its parent.
  `getDecks`, `getDecksByIds`, and `getDeck` return the resolved parent as `parentId`.
  Decks list by title, case-insensitive, then by id, instead of by `created_at`.
  Writes do not set the parent yet.
  `docs/specs/DECKS.md` (§Listing and Navigation) states the title order, and §Mobile App inherits it.
  Constraints: SQL that runs on SQLite 3.44 (`agents/DB.md`).
  The CTE text is written once per host; the shared repo cases keep them equal.
  Done when: shared repo cases (`crates/koloda/tests/repo-cases/`) cover a chain, an orphan, a two-deck cycle,
  a three-deck cycle, a deck hanging off a cycle, and the title order;
  `cargo test -p koloda`, `bunx nx test @koloda/db-sqlite`, `bun run check:host-types`, and `bun run check:docs` pass.
  Commit: Store a parent on decks and read the resolved tree
  Depends on: none

- [x] 2. Sync deck parents in a `decks.parent` group at decks schema 2
  Goal: Carry a deck's parent between devices, under the existing schema gate.
  This is the protocol's first schema bump; every kind is at schema 1 and the client has one `SCHEMA` constant
  (`crates/koloda-sync/src/client.rs`).
  In `crates/koloda-sync-proto`: each kind has its own schema in the registry; `decks` goes to 2 and gains a
  `parent` group of class update, columns `parent_id` and `updated_at`, lane hot, no header `parent`, no refs,
  contributing to `updated_at`.
  `parent_id` is a soft reference: it applies even when it names an absent or deleted deck.
  Add golden fixtures for every `decks` group at schema 2; the client still decodes schema 1.
  In `crates/koloda-sync`: the device advertises its highest schema per kind, and encodes each kind at the space's
  `write_schema` from the device record, never above its own.
  A `decks.parent` write captured while the space's `decks` write schema is below 2 is held locally, in `sync_held`
  under a new local reason, not in the outbox.
  When a device record shows the space at `decks` 2, those rows regenerate at the tail at schema 2, keeping stamp
  and `commit_id`, as a released `quota` hold does.
  A `held { schema }` reply for a kind this app writes at the space's newer schema regenerates at that schema.
  In `crates/koloda` sync: apply writes `parent_id`; joining with Add remints `parent_id` values that name reminted
  decks; heal re-push and backfill encode the register.
  The server accepts the group (`crates/koloda-server`).
  A test-only capture of a parent write exercises this; product writes come in item 3.
  Update `crates/koloda-sync-proto/PROTOCOL.md`: §Groups (table and who writes what), §Classes or §Arrivals for the
  soft reference, §`updated_at`, §Cascades by ancestry and header refs, §Collision outcomes (two moves of one deck;
  moves that form a cycle; a move under a deck deleted at the same time), and §Schema versions (writing at the space's
  schema, the local hold, regeneration after a raise).
  Update `crates/koloda-sync/README.md`, `crates/koloda/src/repo/sync/README.md`, and
  `crates/koloda-server/README.md` with the rollout: server, then devices, then `write-schema` for `decks`.
  Constraints: no new ruling and nothing from PROTOCOL.md §Rejected designs.
  No product UI.
  Done when: engine tests cover the hold below schema 2 and its release after a raise, a schema-1 deck rename
  regenerating at 2 after a `held { schema }`, applying a parent that names an absent deck, and a remint on join;
  `cargo test -p koloda-sync-proto -p koloda-sync -p koloda-server -p koloda` and `bun run check:docs` pass.
  Commit: Sync deck parents in a decks.parent group at decks schema 2
  Depends on: 1

- [x] 3. Add and move decks under a parent on both hosts
  Goal: Let the domain and repos make a subdeck and move a deck, and capture the move for sync.
  `insertDeckSchema` and `updateDeckSchema` accept an optional `parentId`; the Rust domain mirrors them.
  Add and update reject a parent that is not a live deck, the deck itself, or one of its resolved descendants.
  Both repos write `parent_id`; the desktop repo captures `decks.parent` in the create commit when the parent is set,
  and on update when it changed (PROTOCOL.md §Groups, "An edit form that saves several columns").
  `DECK_SYNC_GROUPS` gains `parentId`, so a synced move refreshes an untouched picker.
  Invalidate the deck, lesson, and statistics queries a move changes (`docs/decisions/CACHE-REFRESH.md`).
  Constraints: no UI.
  Done when: repo cases on both hosts cover adding under a parent, moving to another parent and to the root, and
  each rejected parent; a desktop capture test shows the groups each write emits;
  `cargo test -p koloda`, `bunx nx run-many -t test -p @koloda/db-sqlite @koloda/srs @koloda/srs-react`, and
  `bun run check:host-types` pass.
  Commit: Add and move decks under a parent
  Depends on: 2

- [x] 4. Delete a deck with its subtree
  Goal: Deleting a deck deletes its resolved subtree, after a confirmation that counts decks and cards.
  Both repos work out the subtree with the item 1 CTE and delete each deck, its cards, and their reviews in one
  transaction; the desktop repo captures one tombstone per deck.
  A deck another device moves under it at the same time survives as a root.
  A host query returns the subtree's deck and card counts; the desktop and web dialog
  (`libs/srs-react/src/lib/decks/delete-deck.tsx`) and the phone's deck delete dialog show both.
  The phone gets the query through its façade (`apps/mobile/src-rust`).
  `docs/specs/DECKS.md` (§Deleting Decks, §Mobile App) states the subtree delete and the counts.
  Done when: repo cases on both hosts cover deleting a root, a middle deck, and a leaf; dialog tests cover the
  counts with and without subdecks; `cargo test -p koloda`, `bunx nx run-many -t test -p @koloda/db-sqlite
  @koloda/srs-react @koloda/mobile`, `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Delete a deck with its subtree
  Depends on: 3

- [x] 5. Show decks as a collapsible tree in the deck list
  Goal: The deck list (`libs/app-react/src/lib/routes/_.decks.tsx`) shows the resolved tree, siblings by title,
  and each parent collapses.
  A pure function in `libs/srs` builds the tree from the resolved parents.
  Which decks are collapsed is kept per device in a new `localStorage` key; add it to
  `docs/decisions/STORAGE-BUCKETS.md`.
  `docs/specs/DECKS.md` (§Listing and Navigation) describes the tree and collapsing.
  Constraints: `agents/CSS.md`; keyboard reaches collapse toggles.
  Done when: unit tests for the tree builder and the list;
  `bunx nx run-many -t test -p @koloda/srs @koloda/app-react`,
  `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Show decks as a collapsible tree in the deck list
  Depends on: 1

- [x] 6. Choose a deck's parent in the deck form
  Goal: Adding a deck and its Details tab offer a parent picker, listing decks as an indented tree with a "None"
  root entry.
  Details leaves out the deck itself and its descendants.
  Choosing a parent while adding preselects the parent's preset and template, unless the user changed them.
  Rejected parents show their error under the picker.
  `docs/specs/DECKS.md` (§Adding Decks, §Editing Decks) states the picker and the defaults.
  Done when: form tests cover the picker, the excluded decks, the preset and template defaults, and a synced move
  refreshing an untouched picker; `bunx nx test @koloda/srs-react`, `bun run check:i18n`, and
  `bun run check:docs` pass.
  Commit: Choose a deck's parent in the deck form
  Depends on: 3, 5

- [x] 7. Move a deck by dragging it in the deck list
  Goal: Dragging a deck onto another deck makes it that deck's child; dropping it on the list's root area makes it
  a root.
  A drop that would make a cycle is refused before any write.
  Use `@dnd-kit/react`, already a dependency.
  `docs/specs/DECKS.md` (§Listing and Navigation) states dragging and the refused drops.
  Constraints: the picker from item 6 stays the keyboard path.
  Done when: tests cover a drop onto a deck, onto the root area, and a refused drop;
  `bunx nx run-many -t test -p @koloda/app-react @koloda/srs-react` and `bun run check:docs` pass.
  Commit: Move a deck by dragging it in the deck list
  Depends on: 5, 6

- [x] 8. Study a deck with its subdecks
  Goal: A lesson on a deck takes cards from the deck and its resolved descendants, and the lessons overview shows
  the tree with each parent's counts summed over its subtree.
  Both lesson repos expand a deck filter through the item 1 CTE.
  The all-decks row still counts each card once.
  The overview (`libs/srs-react/src/lib/lessons/lessons-table.tsx`) indents subdecks and collapses parents, sharing
  the device's collapsed set from item 5.
  The phone's Lessons tab keeps flat rows, now with subtree counts.
  `docs/specs/LESSONS.md` (§Lessons Overview and §Mobile App) states the subtree counts and study.
  Done when: repo cases on both hosts cover a parent's amounts and lesson cards, and the all-decks totals;
  overview tests cover the tree; `cargo test -p koloda`,
  `bunx nx run-many -t test -p @koloda/db-sqlite @koloda/srs-react`, and
  `bun run check:docs` pass.
  Commit: Study a deck with its subdecks
  Depends on: 5

- [x] 9. Scope statistics to a deck or its subtree
  Goal: The statistics deck filter lists decks as a tree and, for a deck with subdecks, chooses this deck only or
  the deck with its subdecks.
  The statistics read on both hosts takes the choice; a subtree uses the item 1 CTE.
  Desired retention shows only when every deck in scope shares one preset.
  `docs/specs/STATISTICS.md` states the filter and the retention rule.
  Done when: repo cases on both hosts cover both scopes; page tests cover the choice;
  `cargo test -p koloda`, `bunx nx run-many -t test -p @koloda/db-sqlite @koloda/srs-react`, `bun run check:host-types`,
  `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Scope statistics to a deck or its subtree
  Depends on: 1

- [x] 10. Show a deck's cards with or without its subdecks
  Goal: A deck with subdecks offers this deck only (the default) or the deck with its subdecks on its Cards tab.
  With subdecks, each card shows its deck's title.
  Card reads take the choice on both hosts; the phone keeps this deck only.
  `docs/specs/CARDS.md` states the choice.
  Done when: repo cases on both hosts cover both scopes; Cards tab tests cover the choice;
  `cargo test -p koloda`, `bunx nx run-many -t test -p @koloda/db-sqlite @koloda/srs-react`, `bun run check:host-types`,
  `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Show a deck's cards with or without its subdecks
  Depends on: 1

- [x] 11. Show deck paths to the assistant and let it add subdecks
  Goal: `list_decks` and `get_deck` (`libs/ai/src/lib/assistant-tools.ts`) return each deck's path, such as
  `Japanese › Vocab`, built from resolved parents; `add_deck` takes an optional parent.
  `docs/specs/ASSISTANT-DATA-ACCESS.md` states the path and the parent.
  Done when: tool and executor tests cover paths, an orphan, and adding under a parent;
  `bunx nx test @koloda/ai` and `bun run check:docs` pass.
  Commit: Show deck paths to the assistant and let it add subdecks
  Depends on: 3

## Outcome

Decks nest under a parent deck on desktop and web.
A deck stores a parent, and both hosts read the resolved tree: a missing parent reads as top-level, and a cycle breaks
at its smallest id.
Parents sync in a `decks.parent` group at decks schema 2; a device holds parent writes until the operator raises the
space's write schema (rollout: server, devices, then `write-schema`).
The deck form picks a parent, the deck list shows a collapsible tree and moves a deck by dragging, and deleting a deck
deletes its subtree after a confirmation that counts decks and cards.
A lesson on a deck covers its subtree, and the lessons overview shows the tree with subtree counts.
Statistics and the Cards tab choose between this deck only and the deck with its subdecks; statistics default to the
subtree, the Cards tab to this deck only.
The assistant sees each deck's path, adds a deck under a parent, and reads lesson figures and statistics for a deck
with its subdecks.
The phone keeps flat lists, with subtree counts, subtree study, and subtree delete.
`docs/specs/LESSONS.md` ends 8 bytes under the 16 KB help-topic limit; its next change needs a split.
Left for later: the phone's tree, moving, and subtree choice; the LESSONS.md split; the manual checks
(`tasks/DEFERRED.md`).

Spec: docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/CARDS.md, docs/specs/DECKS.md, docs/specs/LESSONS.md, docs/specs/STATISTICS.md
Review: not run
Change rounds: 0

# Card tags: tag entries, filter by tag, study a tag

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/ENTRIES.md, docs/specs/CARDS.md, docs/specs/LESSONS.md, docs/specs/LESSON-SESSION.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/BACKWARDS-COMPATIBILITY.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/CACHE-REFRESH.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-sync/README.md, crates/koloda-server/README.md, agents/ADD-HOST-COMMAND.md, crates/koloda-host/README.md, libs/native-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/mobile/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md
Flow: local

## Intent

Let the user tag entries, find cards by tag, and study a tag.
Koloda has no tags today.
Anki users organize with them, often hierarchically (`japanese::grammar`), and study a tag across decks.
Import keeps Anki's tags, and uses tags for what Koloda has no other place for (backlog item `anki-import`).

Scheduled from the backlog brief `tasks/backlog/card-tags.md`, read at `e3f6e7dc`; provenance only.

Shape, from the brief:

- Tags sit on entries (task `card-variants`), so all cards of an entry share them.
- The user adds and removes tags in the editor, and on a selection in the cards table.
- The cards table filters by tag, and a lesson can be started on a tag.
- Tags nest by name with `::`, as in Anki.

Decided in the brief, for the import task to build on:

- Import maps Anki's flags and "marked" to tags, such as `flag:red` and `marked`.
- Import records per-entry problems as tags, such as `import::missing-media`, so the user can find and fix them.

Related backlog items:

- `anki-import` writes tags as above, and `{{Tags}}` in Anki templates is dropped there.
- `leech-detection` tags a leech card, as Anki does with `leech`; tags sit on entries, so it would tag the entry.

Done when: the user can tag an entry in the editor and on a table selection, filter the cards table by a tag
and its children, start a lesson on a tag, and see the tags on another synced device.

## Scope

In:

- Tags on entries, stored on both hosts, synced as one `entries.tags` group at `entries` schema 2.
- Tag names by Anki's rules, and `::` nesting in filters and lessons.
- Tags in the add dialog and the card editor on desktop and web.
- A tag filter and a Tags column in the cards table, and adding or removing tags on a selection.
- A lesson on a tag, within the lesson's deck scope (a deck with its subdecks, or all decks).

Out:

- Import itself (`anki-import`), and leech tagging (`leech-detection`).
- Renaming or deleting a tag everywhere (question 2).
- A card view across all decks (question 3).
- Statistics by tag, the assistant and tags, and tags on the phone (questions 4–6).
  The phone keeps an entry's tags when it edits the entry, and shows none.

## Open questions

- [x] 1. How do tags merge in sync when two devices change one entry's tags? — The whole set, last writer wins.
  One `entries` / `tags` update group holds the entry's full tag list, in the hot lane.
  A concurrent change on another device is lost, as for every other group.
  A new group bumps `entries` to schema 2 (PROTOCOL.md §Schema versions), behind the gate `decks.parent` built.
  Rollout: the server, then every device, then the operator raises `entries` with `koloda-server write-schema`.
  Until the raise, a synced device holds its tag writes locally, as it held deck parents.
- [x] 2. Case, whitespace, and allowed characters; renaming a tag everywhere? — Anki's rules, no rename.
  A tag has no whitespace: whitespace separates tags when they are typed.
  Tags match ignoring case.
  A new tag that matches a tag already in the library takes that tag's spelling.
  `::` nests: `a::b` is a child of `a`.
  Renaming or deleting a tag across entries is left for a later task.
- [x] 3. Where does a tag span decks? — Within the existing deck scopes.
  The cards table filters by tag within its deck, with or without subdecks.
  A tag lesson starts from the lesson start, for a deck with its subdecks or for all decks.
  No new card view across all decks.
- [x] 4. Statistics filtered by tag? — Later, not in this task.
- [x] 5. The assistant reading and setting tags? — Later, not in this task.
- [x] 6. The phone: tags on the phone? — Later, not in this task.
- [x] 7. Does a tag change count as an edit of the entry, changing its cards' update time? — No.
  ENTRIES.md (§Editing Entries) keeps saying the update time changes only when the content is edited.
  Anki does change a note's modification time on a tag change; Koloda does not follow it here.
  `entries.tags` carries no `updated_at` and does not contribute to it (item 2).

## Plan

- [x] 1. Store tags on entries and read them with cards on both hosts
  Goal: Add a tag list to every entry, with the tag rules, and return it on both hosts' entry and card reads.
  Add `crates/koloda/src/migrations/V27__entry_tags.sql`:
  `ALTER TABLE entries ADD COLUMN tags text NOT NULL DEFAULT '[]'`, a JSON array of strings.
  Update `schema-inventory.json` as `agents/DB.md` (§Schema Change Workflow) says.
  Add the tag rules once per language, in `libs/srs/src/lib/tags.ts` and `crates/koloda/src/domain/tags.rs`:
  parse typed text into tags (split on whitespace, drop empties, drop leading and trailing `::`);
  dedupe ignoring case, keeping the first spelling; and match a tag against a filter tag,
  where `a` matches `a`, `A`, and `a::b` but not `ab`.
  Shared rule cases (`crates/koloda/tests/cases/tags.json`) keep the two equal.
  `Entry` gains `tags: string[]` in `libs/srs/src/lib/entries.ts` and `crates/koloda/src/domain/entries.rs`,
  and `Card` gains its entry's `tags`, joined like `content`; regenerate the host types.
  Both repos (`crates/koloda/src/repo/`, `libs/db-sqlite/src/lib/`) read the column on every entry and card read.
  Writes do not set tags yet.
  Constraints: SQL that runs on SQLite 3.44 (`agents/DB.md`).
  No sync, no UI, no spec change: nothing a user sees changes yet.
  Done when: the shared rule cases pass on both sides; repo cases on both hosts read an entry's tags on its cards;
  `cargo test -p koloda`, `bunx nx run-many -t test -p @koloda/srs @koloda/db-sqlite`,
  `bun run check:host-types`, and `bun run check:docs` pass.
  Commit: Store tags on entries and read them with cards
  Depends on: none

- [x] 2. Sync entry tags in an `entries.tags` group at entries schema 2
  Goal: Carry an entry's tags between devices, under the schema gate `decks.parent` uses.
  In `crates/koloda-sync-proto`: `entries` goes to schema 2 and gains a `tags` group of class update,
  column `tags` only, lane hot, no refs; it does not contribute to `updated_at` (question 7).
  Add golden fixtures for every `entries` group at schema 2; the client still decodes schema 1.
  An entry create carries no tags, as a deck create carries no pointers;
  an entry added with tags writes `entries.tags` in the same commit (item 3).
  In `crates/koloda-sync`: an `entries.tags` write captured below `entries` schema 2 waits in `sync_held` with the
  reason `space_schema`, and goes out after the raise, as a `decks.parent` write does.
  In `crates/koloda` sync: apply writes `tags`; heal re-push and backfill encode the register;
  joining with Add keeps tags as they are.
  The server accepts the group (`crates/koloda-server`).
  A test-only capture of a tag write exercises this; product writes come in item 3.
  Update `crates/koloda-sync-proto/PROTOCOL.md`: §Groups (table and who writes what),
  §`updated_at` (`entries.tags` does not contribute),
  §Collision outcomes (two tag changes on one entry: the later stamp wins whole), and §Schema versions
  (the `entries` raise beside the `decks` one).
  Update `crates/koloda-sync/README.md`, `crates/koloda/src/repo/sync/README.md`, and
  `crates/koloda-server/README.md` with the rollout: server, then devices, then `write-schema` for `entries`.
  Constraints: no new ruling and nothing from PROTOCOL.md §Rejected designs.
  No product UI.
  Done when: engine tests cover a tag write held below schema 2 and released after a raise, two concurrent tag
  changes converging, and a create and its tags in one commit applying together;
  `cargo test -p koloda-sync-proto -p koloda-sync -p koloda-server -p koloda` and `bun run check:docs` pass.
  Commit: Sync entry tags in an entries.tags group at entries schema 2
  Depends on: 1

- [x] 3. Set entry tags on add, on edit, and on a selection, on both hosts
  Goal: Let the domain and both repos write tags, and list the library's tags.
  `insertEntrySchema` and `updateEntrySchema` accept `tags`, optional on insert; the Rust domain mirrors them.
  A new write `updateEntriesTags({ ids, add, remove })` adds and removes tags on several entries in one transaction.
  `remove` takes a tag with its children, by the item 1 match.
  Every write parses and dedupes by the item 1 rules.
  A tag that matches a tag already in the library, ignoring case, is stored with that tag's spelling.
  A new read `getTags()` lists the library's distinct tags, by name, ignoring case.
  On desktop, `update_entries_tags` and `get_tags` are host commands (`agents/ADD-HOST-COMMAND.md`).
  The desktop repo captures `entries.tags` in an entry's create commit when it has tags,
  on update only when the tags changed, and once per changed entry in one commit for `updateEntriesTags`.
  An entry with unchanged tags emits nothing (PROTOCOL.md §Groups, "An edit form that saves several columns").
  Invalidate the card, tag, and lesson queries a tag write changes (`docs/decisions/CACHE-REFRESH.md`).
  Constraints: no UI.
  Batch add keeps working without tags, so the assistant's adds are unchanged.
  Done when: repo cases on both hosts cover add with tags, edit, `updateEntriesTags` with children removed,
  the library spelling, and `getTags`; a desktop capture test shows the groups each write emits;
  `cargo test -p koloda`, `bunx nx run-many -t test -p @koloda/db-sqlite @koloda/srs @koloda/srs-react`, and
  `bun run check:host-types` pass.
  Commit: Set entry tags on add, on edit, and on a selection
  Depends on: 2

- [x] 4. Edit tags in the add dialog and the card editor
  Goal: The add dialog and the card details editor show a tags input under the fields, on desktop and web.
  Typing splits tags on whitespace; the input suggests tags from `getTags()` that start with the typed text.
  Each tag shows as a removable chip.
  The add dialog keeps its tags after a successful add, so the next card gets them too, as in Anki.
  The editor saves tags with the content; saving only a tag change is allowed.
  `ENTRY_SYNC_GROUPS` (`libs/srs-react/src/lib/cards/card-rules.ts`) and
  `crates/koloda/tests/cases/editor-sync-groups.json` gain `tags` with the editor's field;
  the phone's card form, which has no tags, keeps refreshing `content` only.
  Add §Tags to `docs/specs/ENTRIES.md`: what a tag is, the rules from question 2, nesting, and that every card of
  the entry shares them; state in §Adding Entries and §Editing Entries what the dialogs do with tags,
  and that a tag change leaves the update time as it is (question 7).
  State in `docs/specs/CARDS.md` (§Mobile App) that the phone shows no tags and keeps them when it edits an entry.
  Constraints: strings through `agents/I18N.md`; `className` through `agents/CSS.md`.
  Done when: component tests cover typing, suggesting, removing, the add dialog keeping tags, and a tags-only save;
  `bunx nx test @koloda/srs-react`, `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Edit tags in the add dialog and the card editor
  Depends on: 3

- [x] 5. Filter the cards table by tag and show a Tags column
  Goal: The cards table's filters offer the tags of the cards in view, and show the cards that carry a chosen tag
  or one of its children; a Tags column lists a card's tags.
  The filter lists tags as a tree by `::`; a card matches any chosen tag, as the other filters do.
  The Tags column starts hidden, like the time columns, and sorts by the text it shows.
  Search does not match tags.
  The stack view has no tag filter, as it has no filters.
  `docs/specs/CARDS.md` (§Table View) states the filter and the column.
  Constraints: filtering stays in the table, on the cards it already read.
  Done when: table tests cover the filter with a parent and a child tag, its reset, and the column;
  `bunx nx test @koloda/srs-react`, `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Filter the cards table by tag
  Depends on: 1

- [x] 6. Add and remove tags on a selection of cards
  Goal: The table's selection controls offer "Add tags" and "Remove tags", each a small dialog with the item 4 input.
  They call `updateEntriesTags` on the selected cards' entries that match the search and the filters, each entry once.
  "Remove tags" suggests only the tags the selection carries.
  `docs/specs/CARDS.md` (§Table View) states both, beside the selection's delete and reset.
  Done when: tests cover both actions on a selection holding two cards of one entry;
  `bunx nx test @koloda/srs-react`, `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Add and remove tags on a selection of cards
  Depends on: 4, 5

- [x] 7. Study a tag
  Goal: The lesson start offers a tag, and the lesson takes only the cards whose entry carries it or a child of it.
  `LessonFilters` (`libs/srs/src/lib/lessons.ts`) gains an optional `tag`; the Rust domain mirrors it.
  Both lesson repos filter amounts and lesson cards by the tag through `json_each`, with the item 1 match,
  within the deck scope the lesson already has.
  The new-card rule per entry (LESSONS.md §New Cards of an Entry) and the daily limits apply as before.
  Lesson init (`lesson-init-table.tsx`, `lesson-init-list.tsx`) shows a tag choice, defaulting to none,
  listing the tags of the cards in scope; choosing one refreshes the amounts.
  The phone's lessons are unchanged.
  `docs/specs/LESSONS.md` (§Starting a Lesson, §Mobile App) and `docs/specs/LESSON-SESSION.md` (§Init) state the
  choice.
  Done when: repo cases on both hosts cover amounts and lesson cards for a tag with a child, under a deck and for
  all decks; init tests cover choosing a tag; `cargo test -p koloda`,
  `bunx nx run-many -t test -p @koloda/db-sqlite @koloda/srs-react`, `bun run check:host-types`,
  `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Study a tag
  Depends on: 3

## Outcome

Entries now carry tags, stored on both hosts and synced as one `entries.tags` group at `entries` schema 2.
Tags follow Anki's rules: no whitespace, matched ignoring case, a new tag takes the library's spelling, and `::` nests.
The add dialog and the card editor edit tags, and the add dialog keeps them for the next card.
The cards table shows a Tags column, filters by a tag and its children, and adds or removes tags on a selection.
The lesson start offers a tag within the lesson's deck scope; choosing one counts the cards again, and Start waits.
A tag change leaves the entry's update time alone.
The phone shows no tags and keeps them when it edits an entry.

Deviations from the plan:

- Item 2's sync tests live in the `koloda` integration tests, not the `koloda-sync` engine tests;
  the `koloda-sync` and `repo/sync` READMEs needed no change.
- The editor's sync groups moved from item 3 to item 4, where the phone got its own list.
- A self-review fix commit after item 7 put the tags box and chips on the shared focus ring.

Renaming a tag, statistics by tag, the assistant and tags, and tags on the phone stay out, as questions 2 and 4–6
decided.

Spec: docs/specs/CARDS.md, docs/specs/ENTRIES.md, docs/specs/LESSON-SESSION.md, docs/specs/LESSONS.md
Review: blocking 2 (CSS §Behavioral utilities, FUNCTIONAL-SPECIFICATIONS §No chrome)
Change rounds: 0

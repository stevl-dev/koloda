# Card tags: tag entries, filter by tag, study a tag

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/ENTRIES.md, docs/specs/CARDS.md, docs/specs/LESSONS.md, docs/specs/LESSON-SESSION.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/BACKWARDS-COMPATIBILITY.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/CACHE-REFRESH.md, agents/RUST.md, crates/koloda/src/repo/sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda-host/README.md, libs/native-host/README.md, docs/decisions/HOST-COMMANDS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md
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

In: to be settled by the open questions.
Out: import itself (`anki-import`), and leech tagging (`leech-detection`).

## Open questions

- [ ] 1. How do tags merge in sync when two devices change one entry's tags? — open
  Today a field group is a last-writer-wins register (PROTOCOL.md §Field groups and merge).
  A new `entries` group bumps the `entries` schema to 2, so the operator raise runs as for `decks.parent`.
- [ ] 2. Case, whitespace, and allowed characters in a tag; is renaming a tag everywhere in scope? — open
- [ ] 3. Where does a tag span decks: a cross-deck card view, and where a tag lesson starts? — open
  The cards table is per deck today, with an optional subdeck scope (CARDS.md §Table View).
- [ ] 4. Statistics filtered by tag: in this task or later? — open
- [ ] 5. The assistant reading tags, and tagging the cards it proposes: in this task or later? — open
- [ ] 6. The phone: showing, editing, and filtering by tags, and tag lessons: in this task or later? — open

## Plan

To be written once the open questions are answered.

## Outcome

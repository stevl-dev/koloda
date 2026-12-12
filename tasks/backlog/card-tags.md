# Tags

Koloda has no tags.
Anki users organize with them, often hierarchically (`japanese::grammar`), and study a tag across decks.
Import keeps Anki's tags and uses tags for what Koloda has no other place for (`tasks/backlog/anki-import.md`).

## Shape

- Tags on notes (`tasks/backlog/card-variants.md`), so a note's cards share them.
- Add and remove tags in the editor and on a selection in the table.
- Filter the table by tag, and start a lesson on a tag.
- Hierarchy by name with `::`, as in Anki.

## Decided

- Import maps Anki's flags and "marked" to tags, such as `flag:red` and `marked`.
- Import records per-note problems as tags, such as `import::missing-media`, so the user can find and fix them.

## Open questions

- Case and whitespace rules, and renaming a tag everywhere.
- A cross-deck view: the table is per deck today, and a tag spans decks.
- Statistics filtered by tag.
- The assistant: reading tags, and tagging the cards it proposes.
- The sync field group, and how two devices adding and removing tags on one note merge.

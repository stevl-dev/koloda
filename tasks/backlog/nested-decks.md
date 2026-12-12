# Nested decks

Decks are a flat list today.
Anki decks nest (`Japanese::Vocab`), and large shared decks arrive as deep trees whose branches users study apart.
Import keeps an Anki deck's place in its tree (`tasks/backlog/anki-import.md`).

## What nesting gives

- Studying a parent deck studies its subdecks with it.
- The deck list shows a tree with summed counts, and subtrees collapse.
- Statistics and the cards table can cover a subtree.
- Anki also caps a parent's daily limits across its subdecks.
  Koloda's limits are global and only shape lesson defaults, so there is nothing to cap per deck.

## Decided

- A deck has a nullable `parent_id`, not a path in its name.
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
- `docs/decisions/FIXED-CARD-PARENTS.md` is unchanged: decks move, cards still do not.

## Open questions

- Moving a deck: drag in the list, a parent picker in the deck form, or both; and how the phone does it.
- The sync field group for `parent_id`, and whether a move is its own group or part of the deck's.
- Lesson and statistics queries over a subtree: a recursive query, or a closure computed in code.
- The assistant's deck tools show a deck's path, such as `Japanese › Vocab`.

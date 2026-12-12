# Deck description

A deck has notes today, which are the user's own and which the assistant reads.
Anki decks carry a description that the deck's author writes for the people who study it.
Shared decks use it for credits, sources, and study instructions.
Import fills it from the Anki deck (`tasks/backlog/anki-import.md`).

## Decided

- A dedicated description field on decks, separate from deck notes.
- It holds markdown; import converts Anki's HTML description to markdown.

## Open questions

- Where it shows: the deck's page, the lesson start, the deck list.
- Whether the assistant reads it, as it reads notes.
- The sync field group it joins.

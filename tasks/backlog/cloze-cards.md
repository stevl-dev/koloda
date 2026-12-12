# Cloze cards

Cloze hides parts of a text, `{{c1::Paris}} is the capital of {{c2::France}}`, and makes one card per cloze number.
It is the most common note type in large shared Anki decks, such as medical ones.
It needs card variants first (`tasks/backlog/card-variants.md`).

## Shape

- A cloze layout makes its cards from the note's content, not from the template:
  one card per cloze number found in the cloze field.
- The front shows the text with that number's deletions hidden, and an optional hint (`{{c1::Paris::city}}`).
  The back shows them revealed.
- Editing the text adds a card for a new number, and removes or keeps the card of a number that is gone.

## Open questions

- Syntax: Anki's `{{c1::…}}`, which import then keeps as it is, or a markdown-friendly form.
  Anki 26.05 added a new cloze syntax; check what it is before choosing.
- What happens to a card whose cloze number disappears: delete it with its history, or keep it as an orphan.
- How cloze renders inside markdown: a deletion that spans formatting, a list, or a table cell.
- Type-in cloze (`{{type:cloze:Text}}`).
- Image occlusion is a cloze-like kind over an image.
  It is deferred: it needs a mask editor of its own.

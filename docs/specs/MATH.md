# Math

## Scope

Covers formulas in rendered markdown: how they are written, what they may contain, and how they look.
Where markdown is rendered, and what else it may contain, is in RENDERED-MARKDOWN.md (§Allowed Content).
What a cloze deletion is, and how it is written, is in ENTRIES.md (§Cloze Deletions).

## What it is

A card or an assistant message can show math, written as TeX in its markdown.
Formulas show without a network connection.

## Core model

- **Formula** — TeX between two delimiters
- **Inline formula** — one that sits in a line of text
- **Display formula** — one on a line of its own

### Relationships

- Delimiters alone make a formula; there is no math field type and no setting for it.
- A text field shows TeX as written, since it is not markdown.
- The stored text stays as the user typed it.

## Writing a Formula

```text
\( x^2 \)                       an inline formula
\[ x^2 \]                       a display formula
$$ x^2 $$                       a display formula too
\( \ce{2H2 + O2 -> 2H2O} \)     chemistry
```

- A single "$" is text, so prices stay as written.
- A formula with a blank line in it has to start on a line of its own.
- In a table, a "|" inside a formula is written "\|".
- Code shows its delimiters as text.

## How a Formula Shows

- It takes the color of the text around it.
- A display formula wider than its place scrolls sideways.
  In the mobile app, an inline formula wider than its line moves to a line of its own and scrolls too.
- A screen reader reads the TeX in the mobile app.
- One the app cannot read shows as it is written, and the rest of the text still renders.
- Links and images inside a formula do not work.

## Cloze Deletions in a Formula

A deletion can be a part of a formula or go around a whole one.

- It is highlighted by color alone, since a bold symbol means something else in math.
- Some are hidden and shown, but not highlighted: one that cuts through a group in braces or spans cells of a matrix,
  anything in "\pu", and in chemistry a part whose look depends on what it touches, such as an index or a charge without
  braces, an arrow's label, or a group beside a bond.
- An exponent or an index of more than one symbol goes in braces, as it does without a deletion.
- The first "}}" closes a deletion, so one that ends in a brace needs a space before it:

```text
{{c1::\frac{a}{b} }}
x^{ {{c1::10}} }
```

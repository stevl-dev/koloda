# Inline HTML tags on the phone

Status: draft
Guides: agents/TASKS.md, docs/specs/CARDS.md, docs/specs/MATH.md, apps/mobile/README.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md
Flow: local

## Intent

Render `ruby`, `rt`, `rp`, `sub`, `sup`, and `u` in card markdown on the phone, as desktop does.
Today the phone strips the tags, so `H<sub>2</sub>O` reads `H2O`, and `<ruby>漢字<rt>かんじ</rt></ruby>` reads `漢字かんじ`.
Japanese and chemistry decks need the tags once `anki-import` brings them in.

Scheduled from the backlog brief `tasks/backlog/mobile-inline-tags.md`, read at `aecd178df`; provenance only.

Done when, on the phone:

- `u` underlines, `sub` and `sup` are smaller and sit lower and higher, and a `ruby` reading sits over its base;
- they work inside and around emphasis, links, headings, lists, and table cells;
- a cloze deletion inside or around them hides and reveals, highlighted as elsewhere;
- a tag that is not closed, or is nested wrongly, loses no text;
- a screen reader reads the text of the line, once;
- other HTML shows as its text, as today;
- `docs/specs/CARDS.md` (§Rendered Markdown) names the tags.

## Scope

In: the phone's markdown renderer (`apps/mobile/src/cards/card-markdown.tsx`), its tests, and the spec.
Assistant messages share the renderer, so they get the tags too.

Out:

- Other HTML on the phone, and any change to what desktop renders.
- Stored data: the text stays as the user typed it.
- Anki's bracket furigana (`漢字[かんじ]`): `anki-import` turns it into `ruby`.
- Editor buttons for the tags.

## Context

Code facts are as of `aecd178df`.

- `marked` gives each inline tag as its own flat `html` token, so `<sub>`, `2`, `</sub>` are three siblings.
  `renderInline` maps siblings one by one, so the tokens have to be paired into nested ones first.
- Pairs can cross markdown's own nesting: in `**<u>a** b</u>` the opening tag is inside `strong` and the closing one is not.
  A browser repairs this on desktop; the phone needs a rule for a tag without its partner.
- A tag alone on its line starts a block `html` token, and the closing tag is then a separate block.
  `<ruby>漢字<rt>…` at the start of a line is still inline.
- These read the same tokens and must agree with the pairing:
  - `liftBlocks` splits a parent around an image, a player, or a wide formula, which may now sit inside a tag;
  - `mathLabel` builds the label of a run that holds a formula;
  - `paintCloze` relies on a walk in text order, so the reading must be walked after its base, though it is drawn above.
- React Native's `Text` has no style for a baseline shift, so `sub`, `sup`, and `ruby` need inline views; `u` is nested text.
  The renderer already puts one inline view in text: `RaTeXView`, for formulas.
- An inline view does not wrap, does not inherit the text style around it, and is not read as part of the line's text.
  So a long `ruby` can overflow the line, bold and link color have to be passed down, and the run needs a label.
- The body has a fixed `lineHeight` of 24 at size 16, which has no room for a reading above the text.
- `markdownToPlainText` (`libs/srs/src/lib/markdown-text.ts`) drops tags for the cards table on every host.
- `docs/specs/CARDS.md` feeds the assistant's help (`libs/ai/src/lib/help-corpus-*.generated.ts`).

How inline views align and size on Android and iOS was not run.
Tests under Jest cannot show it, so it needs an app run, which the human approves first.

## Open questions

Each has a proposed answer, not yet agreed.

- [ ] 1. Whether these six become the documented tags of every platform, with other HTML officially unsupported. — open.
  Proposed: the spec names the six as what works everywhere, and says other HTML may show differently per app.
  Desktop keeps rendering what it renders today.
- [ ] 2. How a long `ruby` wraps. — open.
  Proposed: it stays whole and moves to the next line; one wider than the line wraps inside its own view.
  `ruby` with several `rt` splits into one view per pair, so it can wrap between them.
- [ ] 3. Whether lines with `ruby` get taller. — open.
  Proposed: a text run that holds `ruby` gets a larger line height for all its lines, and other runs keep theirs.
- [ ] 4. What a screen reader reads for `ruby`. — open.
  Proposed: the base and then the reading, as the text is written, without the `rp` parentheses.
- [ ] 5. The cards table shows `漢字かんじ` for `ruby`, on every host. — open.
  Proposed: leave it, since search finds both parts; changing it is a change to `libs/srs` and desktop.

## Outcome

Spec: none — not started
Review: not run
Change rounds: 0

# Inline HTML tags on the phone

Status: done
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

The human agreed to each proposed answer.

- [x] 1. Whether these six become the documented tags of every platform, with other HTML officially unsupported. —
  The spec names the six as what works everywhere, and says other HTML may show differently per app.
  Desktop keeps rendering what it renders today.
- [x] 2. How a long `ruby` wraps. —
  It stays whole and moves to the next line; one wider than the line wraps inside its own view.
  `ruby` with several `rt` splits into one view per pair, so it can wrap between them.
- [x] 3. Whether lines with `ruby` get taller. —
  A text run that holds `ruby` gets a larger line height for all its lines, and other runs keep theirs.
- [x] 4. What a screen reader reads for `ruby`. —
  The base and then the reading, as the text is written, without the `rp` parentheses.
- [x] 5. The cards table shows `漢字かんじ` for `ruby`, on every host. —
  Leave it, since search finds both parts; changing it is a change to `libs/srs` and desktop.

## Progress

- `apps/mobile/src/cards/inline-tags.ts` pairs the tags, and `card-markdown.tsx` draws them.
- The tags also work in a block of raw HTML, such as a `ruby` written over several lines.
- Seen on the Android emulator (API 36), with a card of every tag at text sizes 1, 1.3, and 2, and in a cloze preview:
  scripts, readings, wrapping, links, tables, headings, and the labels for a screen reader are right.
  Japanese bases sit about 1 dp low, since their font's descent differs.
  The run found two faults, both fixed: a list marker stood too high beside a `ruby`, and at a large text size lines with
  `ruby` overlapped, because Android enlarges big sizes less than small ones.
- A review in a new session found two faults and a nit, all fixed (Outcome).
  No app was run after those fixes.
- iOS was not run.
  Its shift comes from React Native 0.88.1's source: iOS raises text in a set line height but not the views in it.
  That source creates an inline view with no font, and then places it by its font's descent.
  If UIKit fills none in, scripts and readings sit up to about 4 pt too low at the body's size.
  TalkBack was not turned on; the labels were read from the view tree.
- Every step of `check:changed` passed.
- `docs/specs/CARDS.md` is 84 bytes under the 16 KB limit of a help topic, so its next addition has to split it.
- Known: a list item that opens with a `ruby` split over several lines, or with a nested list, keeps its marker at the
  top; nobody is expected to write one.
- Found, not of this task: a task list with blank lines between its items shows each box twice on the phone, as
  `☑ [x] one`, on `main` too.
  There `marked` puts its `checkbox` token inside the item's paragraph, and `renderInline` has no case for it.
  It is in `tasks/DEFERRED.md`.

## Outcome

Card markdown and assistant messages on the phone show `u`, `sub`, `sup`, and `ruby` with `rt` and `rp`, as desktop does.

- They take the style of the text around them, and work inside and around emphasis, links, headings, lists, and tables.
- A cloze deletion inside or around them hides and reveals, highlighted as elsewhere.
- A tag left open ends with its parent, and one closed without being opened is dropped.
- A line with scripts or `ruby` is labeled for a screen reader with its whole text.
- Other HTML still shows as its text.

Checks: `bun run check:changed` passed.
The Android app ran on the emulator before the review's fixes, and nobody has run it with them.
iOS was never run; the checks are in `tasks/CHECKS.md` and `apps/mobile/DEVICE-CHECKS.md`.

Left for later, in `tasks/DEFERRED.md`: the box that shows twice in a task list with blank lines.

Spec: docs/specs/CARDS.md
Review: blocking 2 (a block of raw HTML showed blank lines around its text; the marker of a task stood too high beside a `ruby`), nit 1 (a `ruby` over several lines kept its line breaks inside a cloze deletion), all fixed; out of scope 1 (a task list with blank lines shows each box twice)
Change rounds: 0

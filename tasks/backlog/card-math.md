# Math in cards

Cards cannot show math today.
Anki renders MathJax (`\(…\)`, `\[…\]`) and LaTeX, and math-heavy decks are unreadable without it.
Import needs it before such decks come in (`tasks/backlog/anki-import.md`).

## Shape

- KaTeX in card markdown, rendered offline, on desktop, the web demo, and the phone.
- Inline and display math.

## Open questions

- Delimiters: `$…$` and `$$…$$`, Anki's `\(…\)` and `\[…\]`, or both.
  Import could rewrite Anki's delimiters to whichever is chosen.
- The phone renders markdown natively (`apps/mobile/src/cards/card-markdown.tsx`), with no DOM.
  KaTeX outputs HTML; the phone needs another path, such as an SVG or a WebView per formula.
- Anki's LaTeX (`[latex]…[/latex]`) is rendered to images by an external TeX install.
  Import would keep the images Anki made, or the source as text.

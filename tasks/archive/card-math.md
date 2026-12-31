# Math in cards

Status: done
Guides: agents/TASKS.md, agents/DEPENDENCIES.md, docs/specs/CARDS.md, docs/specs/ENTRIES.md, docs/specs/LESSON-SESSION.md, docs/specs/ASSISTANT-MESSAGES.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/ASSISTANT-MAP.md, agents/CSS.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md
Flow: local

## Intent

Show TeX math in card markdown as formulas, inline and on a line of its own, offline, on every platform.
Math-heavy decks are unreadable without it, and `anki-import` waits on it, since Anki decks use MathJax.

Scheduled from the backlog brief `tasks/backlog/card-math.md`, read at `33601560`; provenance only.

Done when, on desktop, web, and the phone:

- inline and display math in a markdown field shows as formulas in lessons, preview, and the phone's card view;
- a formula takes the text color in every theme, and one wider than the card can be scrolled;
- a formula that cannot be parsed shows its source, and the rest of the card still renders;
- a cloze deletion inside a formula hides and reveals;
- showing a formula contacts no other site;
- `docs/specs/CARDS.md` (§Rendered Markdown) says what math is supported.

## Scope

In: one math tokenizer shared by desktop, web, and the phone; rendering on each; cloze inside math;
the plain text of math in the cards table; assistant messages, which share the renderers; the specs.

Out:

- Stored data: the text stays as the user typed it, with no migration.
- Math in text fields, which are not markdown.
- A formula editor, a toolbar, or a live preview while typing.
- Anki's `[latex]…[/latex]`, which an external TeX install renders to images.
  `anki-import` decides whether it keeps the images or the source.

## Context

Code facts are as of `33601560`, npm facts as of 2026-12-31.

- Desktop and web render through `markdownToHtml` (`libs/srs/src/lib/markdown.ts`), for cards and assistant messages.
  The phone walks tokens of its own `Marked` instance into native views (`apps/mobile/src/cards/card-markdown.tsx`),
  for cards and chat.
  Both instances, and `markdownToPlainText`, must read the same math tokens.
- Today markdown takes math apart: `\(a_1\)` shows as `(a_1)`, `\\` in a matrix becomes `\`, and `a*b*c` turns italic.
  So math has to be a `marked` extension that runs before escapes and emphasis, not a pass over the output.
- The sanitizer drops `style` attributes, and KaTeX's HTML output depends on them.
  Formulas have to be rendered after sanitizing, as the `koloda:` links are, with KaTeX's `trust` off.
  That keeps `\href` and `\includegraphics` from bringing in links and images.
- Both content security policies already allow fonts from the app itself and inline styles.
- Cloze runs before markdown, and three things clash with TeX:
  - `getClozeMarkdown` puts Private Use marks (U+E010, U+E011) around a deletion.
    Inside a formula they reach the TeX source, and `wrapClozeMarks` and `paintCloze` do not expect them there.
  - The first `}}` closes a deletion, so `{{c1::\frac{a}{b}}}` ends one brace early:
    the front reads `[...]}`, and the back comes out right by luck.
    A space, `{{c1::\frac{a}{b} }}`, avoids it.
  - `::` inside a deletion starts its hint.
- `getClozeNumbers` has a Rust twin with shared cases (`crates/koloda/tests/cases/cloze.json`).
  A change to how deletions are parsed changes both sides; a change to rendering alone does not touch Rust.
- The specs feed the assistant's help (`libs/ai/src/lib/help-corpus-*.generated.ts`).

### Packages

| Package | Version | Weekly downloads | Notes |
| --- | --- | --- | --- |
| [`katex`](https://www.npmjs.com/package/katex) | 0.19.6 | 48.8M | MIT, 7 maintainers; 77 KB gzip of JS, 260 KB of woff2 fonts |
| [`marked-katex-extension`](https://www.npmjs.com/package/marked-katex-extension) | 5.1.13 | 511K | MIT, 1 maintainer |
| [`ratex-react-native`](https://www.npmjs.com/package/ratex-react-native) | 0.1.16 | 11K | MIT, 1 maintainer, first published 2026-03-19 |
| [`@mathjax/src`](https://www.npmjs.com/package/@mathjax/src) | 4.1.3 | 286K | Apache-2.0, 3 maintainers |
| [`react-native-svg`](https://www.npmjs.com/package/react-native-svg) | 15.16.2 | 15.8M | MIT; Expo 58 pins 15.16.0 |
| [`react-native-webview`](https://www.npmjs.com/package/react-native-webview) | 17.2.0 | 9.5M | MIT; Expo 58 pins 14.0.1 |

### The phone's paths

KaTeX outputs HTML and MathML, and the phone has no DOM.

- **RaTeX** (`ratex-react-native`): a Rust engine that draws natively with the KaTeX fonts.
  Its README claims baseline alignment inside `<Text>`, and it needs React Native 0.84 (the app has 0.88.1).
  It ships prebuilt binaries, about 2.3 to 3.6 MB per Android architecture.
  It is young, has one maintainer, and is not KaTeX, so some formulas may differ from desktop.
- **MathJax to SVG**, drawn by `react-native-svg`: well maintained, but two new packages and a different typeface.
  Nobody has shown here that MathJax runs under Hermes, and the baseline of inline formulas is ours to compute.
- **A WebView for the whole field**: the same KaTeX as desktop.
  It gives up native text, players, and links in that field, and its height arrives late.
  A WebView per formula is worse: it cannot sit inside a line of text.

Only RaTeX was run (§RaTeX trial).

### RaTeX trial

Run on 2026-12-31 in a throwaway app outside the workspace, with the phone's Expo 58.0.25 and React Native 0.88.1:
a release build for x86_64 on the Android 36 emulator, `ratex-react-native` 0.1.16 against `katex` 0.19.6.
**Android passes; iOS is not tried**, since it needs a Mac.

- It builds with no changes to the Gradle project, and nothing crashed.
- Inline formulas sit on the baseline inside nested `<Text>`, wrap with the line, and follow heading sizes.
  They need `displayMode={false}` and `alignSelf: "baseline"`.
- Display formulas, matrices, and cases draw correctly; a wide one scrolls inside a horizontal `ScrollView`.
- Of 84 formulas, both engines accept the same ones but one: RaTeX refuses `\includegraphics`,
  while KaTeX with `trust` off does not throw on it.
  Both refuse `\sideset`, `\cancelto`, and `\newcommand` for a name that exists.
  This compares what parses, not how each formula looks.
- `\ce` and `\pu` parse in both; KaTeX needs its `mhchem` extra.
- Color does not follow the surrounding text: without `color` a formula is black, so each one is passed its color.
  `\textcolor` colors a part, which a cloze deletion can use.
- A bad formula calls `onError`, and `getTexMetrics` returns null for it synchronously,
  so the source can show from the first render.

## Open questions

The human agreed to all of these on 2026-12-31.

- [x] 1. Delimiters. — `\(…\)` and `\[…\]`, plus `$$…$$` for display; not the single `$…$`.
  Delimiters alone make math, in any markdown field: no math field type, template setting, or schema change.
  Import then keeps Anki's text as it is.
  A single `$` would turn existing cards with prices, such as "$5 and $10", into math.
- [x] 2. The phone's path. — RaTeX, tried first in a throwaway build on Android and iOS, with inline, display, and matrix formulas.
  Android passed (§RaTeX trial); iOS is deferred (§Progress).
  If it fails, the task stops and the human chooses between MathJax with SVG and a WebView.
- [x] 3. New dependencies. — `katex` for desktop and web, and `ratex-react-native` for the phone.
  Not `marked-katex-extension`: it reads only `$` delimiters and renders before the sanitizer.
- [x] 4. Cloze inside math. — support a deletion inside a formula, shown as `[...]` or its hint, and highlighted when revealed.
  Keep Anki's rule that the first `}}` closes, and say in the spec to put a space between braces.
  A smarter parser would read the same text differently from Anki.
- [x] 5. Assistant messages. — replies and reasoning show math too, and the assistant is told which delimiters cards take.
  Models often write `$…$`, which question 1 leaves as text.
- [x] 6. Math in the cards table. — the TeX source without its delimiters, so search finds it.
- [x] 7. Chemistry (`\ce{…}`). — leave it out unless both engines support it.
  The trial showed that both do (§RaTeX trial), so it is in, with KaTeX's `mhchem` extra.

## Progress

- [x] Desktop and web: `libs/srs/src/lib/math.ts` reads formulas, `math-html.ts` draws them, `docs/specs/MATH.md` is
  the spec, and the assistant's prompt names the delimiters.
- iOS: deferred by the human on 2026-12-31, so it does not hold up landing.
  RaTeX has never been built or run on iOS; `tasks/CHECKS.md` has it as an iPhone check.
- [x] Phone: `apps/mobile/src/cards/card-markdown.tsx` draws the shared math tokens with RaTeX.
  `getMathTex` (`libs/srs/src/lib/math.ts`) turns cloze marks into TeX colors for both hosts.
  Jest replaces RaTeX with a stand-in, so no test draws a formula.
- [x] Phone bundle: `markdownToHtml` moved to `@koloda/srs/markdown-html`, so KaTeX and DOMPurify stay out of it.
  The unminified Android bundle went from 17.5 MB to 16.7 MB.
- [x] The real app on the Android 36 emulator, 2026-12-31: a release build with R8 off, formulas put into the database.
  Preview, card view, and lesson draw them, with cloze front and back in a dark theme.
  It showed that a wide inline formula was shrunk and cut off, and that formulas were blank to a screen reader;
  both are fixed.
  Not looked at: the assistant's chat, which uses the same component, and TalkBack itself, only its labels.
- [x] Review in the session, 2026-12-31: eight findings and three nits, all fixed in the commits from `d67eea0e1` on.
  A sideways drag on a wide formula could grade the card.
  Marks around a formula paired with the ones in it.
  A highlighted deletion changed the formula around it, in `\ce{…}`, in an exponent, and in a column of a matrix.
  One around a whole display formula lost it when a line looked like a list item.
  Math in an image's alt text showed as HTML, and a bold symbol in a deletion lost its weight.
  The highlight was compared with the plain formula in KaTeX for every cut of 142 formulas; RaTeX was not run.
- Known: beside a colored operator RaTeX drops some of the spacing that KaTeX keeps.
- Known: a deletion that parts `\sum` or `\lim` from its limits draws them beside the sign on the card that asks for it.
  One that starts or ends inside a command's name, or takes in `\over` or `\choose` but not both its sides, still
  changes the formula there; nobody is expected to write one.
- Found, not of this task: a release build with R8 on, the default, crashes at launch on Android with
  `NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init>`.
  The keep rule of `room-runtime` 2.6.1 names the class without its constructor.
  RaTeX is not the likely cause, but `origin/main` was not built with R8 on to prove it.
  It is in `tasks/DEFERRED.md`.
- [x] Two more fixes after the review, both agreed by the human.
  Emphasis between a formula with `<` and one with `>` showed its asterisks, as in plain text on `main`.
  A deletion in or beside the brackets of a chemical formula, such as `\ce{Ca({{c1::OH}})2}`, was not highlighted.
- [x] The app checks: `tasks/CHECKS.md` and `apps/mobile/DEVICE-CHECKS.md`.

## Outcome

Card markdown and assistant messages show TeX math as formulas on desktop, web, and the phone, with no network.

- `\(…\)` is an inline formula, `\[…\]` and `$$…$$` are display formulas, and a single `$` stays text.
  Chemistry (`\ce` and `\pu`) works too.
- Desktop and web draw with KaTeX 0.19.6 after sanitizing, and the phone draws with RaTeX 0.1.16.
- A formula takes the color of its text, a wide one scrolls, and one that cannot be read shows its source.
- A cloze deletion can be a part of a formula or go around it.
  It is highlighted by color alone, and only where a color does not change the formula (`docs/specs/MATH.md`).
- Emphasis and strikethrough beside a formula read right.
  Text such as `if x<1 it **converges**, if x>1 it diverges`, which showed its asterisks, does too.
- On the phone, a sideways drag on a wide formula scrolls it and never grades, and a screen reader reads the TeX.
- The cards table holds the TeX without its delimiters, and the assistant knows which delimiters to write.

Checks: the parts of `bun run check:changed` passed on the code as it lands.
The rest of `bun run check:push` passed at `6d14c1014`, before the last two fixes, which touch `libs/srs` and a spec.
The highlighted formula was compared with the plain one in KaTeX for 25,560 cuts of 142 formulas (§Progress).
The Android app ran on the emulator before the review's fixes.
Nobody has run an app with them, and RaTeX has never been built for iOS; the checks are in `tasks/CHECKS.md` and
`apps/mobile/DEVICE-CHECKS.md`.

Left for later, in `tasks/DEFERRED.md`: the Android release build that crashes at launch with R8 on, the limits of
`\sum` beside a highlighted deletion, and RaTeX's spacing beside a colored operator.

Spec: docs/specs/ASSISTANT-SETTINGS.md, docs/specs/CARDS.md, docs/specs/ENTRIES.md, docs/specs/LESSON-SESSION.md, docs/specs/MATH.md
Review: blocking 8 (a quick sideways drag on a wide formula grades the card; emphasis pairs with a mark inside a formula; an image's alt text shows a formula as HTML; a highlighted deletion changes a chemical formula; one in an exponent changes it too; a bold symbol loses its weight in a deletion; a deletion around a display formula loses its highlight; ASSISTANT-SETTINGS without the math delimiters), all fixed; nit 3 (the phone's label of a split line, a stale comment, the landing list), all fixed; out of scope 1 (a slow swipe up or down at the edge of a long card on Android), added to the device checks
Change rounds: 2

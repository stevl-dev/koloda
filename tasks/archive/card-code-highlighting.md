# Card code highlighting

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/DEPENDENCIES.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/ADD-COLOR-THEME.md, docs/specs/CARDS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md
Flow: local

## Intent

Fenced code blocks in rendered markdown show their syntax in color, on desktop, on the web, and on the phone.
Programming decks read poorly as plain monospace today, and Anki users get highlighting from an add-on.

Done when:

- a block fenced with a supported language shows colored tokens in card preview and in lessons;
- the phone's card view and lessons show the same block colored too;
- a code block in an assistant reply is colored on desktop, on the web, and on the phone;
- a block with no language or an unknown one shows plain, as today;
- the colors are readable in every color theme, light and dark;
- showing a card still contacts no other site, and the sanitizer still strips inline styles;
- `docs/specs/CARDS.md` (§Rendered Markdown) says which blocks are highlighted.

Provenance: the backlog brief `tasks/backlog/card-code-highlighting.md`, read at `main` `5b8f231b`.

## Scope

In:

- **No stored data changes.**
  The language is already the fence's info string, such as a block fenced as `ts`.
- **Desktop and web** render through `markdownToHtml` in `libs/srs/src/lib/markdown.ts`.
  It parses with a dedicated `Marked` instance (`cardMarkdown`), then sanitizes with DOMPurify,
  with `FORBID_TAGS: ["style"]` and `FORBID_ATTR: ["style"]`.
  Its callers are `libs/srs-react/src/lib/lessons/lesson-card-field-markdown.tsx` (preview and lessons)
  and `libs/assistant-react/src/lib/ui/assistant-markdown.tsx` (assistant messages).
- **Phone** renders `marked` tokens to native views in `apps/mobile/src/cards/card-markdown.tsx`.
  A `code` token is one `<Text>` in `styles.mono` on `colors.codeBackground` (lines 194–197 at `5b8f231b`).
  `CardMarkdown` also renders the phone's assistant chat (`apps/mobile/src/components/assistant-chat.tsx`).
- **Offline highlighter**, bundled with the app; nothing loads from the network.
- **Output is classes** the sanitizer keeps, colored by theme tokens.
  Inline styles are removed by design (`docs/specs/CARDS.md` §Rendered Markdown).
- **Token colors for every theme.**
  The themes are GitHub light and dark, and Atom One light and dark
  (`libs/ui/src/lib/styles/themes/`, and one palette per theme in `apps/mobile/src/colors.ts`).
  Code blocks today take `--tw-prose-pre-code` and `--tw-prose-pre-bg` in `libs/ui/src/lib/styles/utilities.css`.
- **The phone's own path**: highlighted spans become nested native `<Text>` runs.
  It shares the tokenizer if that runs in React Native.

Out:

- `markdownToPlainText` and the cards table: a code block stays plain text there.
- Inline code spans: they have no language.
- Line numbers, copy buttons, and a language label.
- Highlighting in the card editor while typing (question 5).
- Code in assistant reasoning stays muted (question 4).

## Open questions

- [x] 1. Which library, and how much bundle size is acceptable? — `@tanstack/highlight` (MIT),
  with the languages question 2 names, about 28 KB gzip on desktop, web, and the phone.
  The first plan item proves it runs on the phone under Hermes.
  If it does not, the task stops and the human decides the phone's path; lowlight on the phone is one option.
  Facts below are from its docs and repository, read on 2026-12-09, when `main` was at 1.2.12.
  `agents/DEPENDENCIES.md` checks them against the installed version, which npm could not confirm then.
  - Tokenizers are hand-written JS with ordinary regexes: no grammar interpreter, no WASM, no async setup.
    `createHighlighter({ languages, fallbackLanguage })` from `@tanstack/highlight/core` is synchronous,
    as `markdownToHtml` needs.
  - Output is classes only, never inline styles.
    The token classes are a closed set of 20 semantic names, such as `th-keyword`, `th-string`, and `th-comment`.
    They read `--th-*` CSS variables, which each theme's CSS can map to the app's own tokens.
    A theme switch is CSS only and does not re-highlight.
  - It ships GitHub Light, GitHub Dark, and One Dark Pro theme objects.
    Atom One Light needs a theme object of our own.
  - Desktop calls `highlightToHtml()`.
    The phone calls `tokenize()` or `renderTokens()`, a node tree tied to no renderer,
    and turns it into nested `<Text>` runs colored from `apps/mobile/src/colors.ts`.
  - Size, gzip: core about 2 KB, core plus TSX about 4.4 KB, all 79 languages about 28 KB.
  - It has no `marked` adapter; a `code` renderer on `cardMarkdown` calls the highlighter.
  - Risks: the project is young, at about 100 commits.
    Its docs say token boundaries and HTML output are "not frozen", and parser fixes ship as patches.
    Tests check that token classes appear, and do not snapshot exact HTML.
    React Native and Hermes are not mentioned in its docs, so the first plan item proves it on the phone.

  Rejected:
  - `lowlight` (highlight.js grammars as a hast tree): it would also work without a DOM.
    Its `hljs-*` classes are a larger, open set to color in each theme.
  - Shiki: its default output is inline styles.
    `transformerStyleToClass` makes classes, but they are hashes of styles, so colors come from Shiki's theme files.
    Its bundles are megabytes, with TextMate grammars of tens of KB each.
    Its JS regex engine wants the RegExp `v` flag, and drops some grammars without it; Hermes support is unknown.
  - starry-night: it emits GitHub `pl-*` classes, but always needs WASM.
    Its own README suggests lowlight for browsers.
- [x] 2. Which languages ship? — all 79 built-in definitions, `plaintext` included, about 28 KB gzip together.
  A subset would save about 20 KB, and a fence in a left-out language would show plain with no sign why.
  All of them also avoids two registration traps.
  An alias resolves only when its target is registered, so `bash` needs `shell`.
  HTML, Vue, Svelte, EJS, PHP, and Markdown color embedded code only when its language is registered.
  The count is from the docs' language matrix and `src/languages/` at 1.2.12;
  the landing page's "all 30 languages" figure is out of date.
- [x] 3. What does a block with no language or an unknown one show? — plain, as today,
  on the theme's code background and text color.
  Auto-detection is slow and often wrong on short snippets.
  `@tanstack/highlight` falls back to `plaintext` and has no auto-detection.
- [x] 4. Do assistant messages highlight too, or cards only? — replies highlight on desktop and the phone;
  code in reasoning stays muted.
  Replies share the card renderer: `AssistantMarkdown` calls `markdownToHtml`, and the phone's chat uses `CardMarkdown`.
  Streaming adds no new kind of cost.
  `AssistantMarkdown` already re-parses and re-sanitizes the whole message on each chunk.
  TanStack's benchmark highlights 334 docs fixtures in about 5 ms.
  An unclosed fence is code to the end of the message, so its colors may shift while a string or comment is open.
  Reasoning renders muted through `.prose-chat-muted` in `libs/ui/src/lib/styles/utilities.css`.
  That class points the `--th-*` variables back at its muted foreground, so reasoning code stays gray.
  At `5b8f231b`, the phone's chat does not show reasoning, so this applies to desktop and web only.
- [x] 5. Are card preview and lessons the only places on desktop that highlight? — everywhere markdown is rendered;
  the card editor stays raw text.
  At `5b8f231b`, `markdownToHtml` has two callers: `LessonCardFieldMarkdown` (preview and lessons)
  and `AssistantMarkdown`.
  On the phone, `CardMarkdown` renders the card view, preview, lessons, and chat.
  The editor is a plain text area; coloring it while typing needs an overlay or a code editor.

## Plan

- [x] 1. Add a shared code highlighter to `libs/srs`
  Goal: one synchronous code highlighter that desktop, web, and the phone all call.
  Add `@tanstack/highlight` to the root `package.json`, pinned with a caret like `marked` and `dompurify`.
  At triage, on 2026-12-09, npm had 1.2.12 as latest, published 2026-11-10.
  It had 397,357 downloads in the week of 2026-12-01, maintainers `tannerlinsley`, `alemtuzlak`, and `kevinvandy`,
  no runtime dependencies, and no install script.
  Before writing code, read the installed types and docs in `node_modules/@tanstack/highlight`.
  Confirm the names this item assumes: `createHighlighter`, `fallbackLanguage`, `tokenize`, `renderTokens`,
  `highlightToHtml`, and the per-language subpaths.
  Add a module in `libs/srs/src/lib/` that builds one highlighter at module load.
  It registers all 79 built-in definitions (question 2), with `plaintext` as the fallback (question 3).
  It exports two functions.
  One returns highlighted HTML for a code string and a fence's info string.
  The other returns the same result as a renderer-neutral tree of text runs, each with its token kind or none.
  Export both from `libs/srs/src/index.ts`.
  Constraints: no DOM, no async setup, and nothing loaded from the network.
  Do not change `markdownToHtml` or the phone here.
  Tests assert token classes and token kinds, never exact HTML, since the library's output is not frozen.
  Done when:
  - `bunx vitest run --config libs/srs/vitest.config.mjs --configLoader runner` passes, with tests that cover:
    - a `ts` block yields keyword and string tokens;
    - the alias `bash` resolves to `shell`;
    - an `html` block colors its embedded `<script>`;
    - a block with no language or an unknown one yields one plain run, with its text escaped in the HTML;
  - `bun run typecheck` passes;
  - the module, bundled to one script in a scratch directory, compiles with
    `node_modules/hermes-compiler/hermesc/linux64-bin/hermesc`.
    This catches regex literals Hermes rejects.
    It does not cover a `RegExp` built at run time; item 2's device check does.
  Commit: Add a shared code highlighter to srs
  Depends on: none

- [x] 2. Highlight code blocks on the phone
  Goal: a fenced block in the phone's card view, preview, lessons, and assistant chat shows colored tokens.
  The phone renders `marked` tokens in `apps/mobile/src/cards/card-markdown.tsx`.
  Its `code` case draws one `<Text>` in `styles.mono` on `colors.codeBackground`.
  Make it call item 1's tree function and draw each run as a nested `<Text>` colored by its token kind.
  A run with no kind keeps `colors.text`.
  Add the token colors to `AppColors` in `apps/mobile/src/colors.ts`, one set per palette.
  GitHub Light and Dark take the library's GitHub theme objects, and Atom One Dark its One Dark Pro object.
  Atom One Light takes the Atom One Light syntax palette.
  Item 3 gives each desktop theme the same values, which keeps that file's existing INVARIANT.
  Add a device check to `apps/mobile/README.md` (§Device checks):
  a card with blocks fenced as `ts`, `python`, `bash`, and `html` shows colored tokens in a light and a dark theme,
  and a block with no language shows plain.
  Constraints: touch only `apps/mobile`.
  Inline code spans stay as they are.
  If the device check shows the library failing under Hermes, stop and report (question 1).
  Done when:
  - `nx run @koloda/mobile:test` passes, with `card-markdown.test.tsx` covering a colored run in a `ts` block
    and one plain run for an unknown language;
  - `bun run typecheck` passes;
  - the new device check passes on the emulator, run by the human or with the human's approval.
  Commit: Highlight code blocks on the phone
  Depends on: 1

- [x] 3. Highlight code blocks on desktop and web
  Goal: a fenced block in card preview, lessons, and assistant replies shows colored tokens, in every theme.
  In `libs/srs/src/lib/markdown.ts`, add a `code` renderer to `cardMarkdown` that calls item 1's HTML function.
  It keeps the `<pre><code>` wrapper marked emits today, so the prose code-block styles still apply.
  Check that DOMPurify keeps the library's `class` attributes and that no `style` attribute reaches the output.
  Color the token classes from theme CSS in `libs/ui/src/lib/styles`, following `agents/ADD-COLOR-THEME.md`:
  - Each theme file holds its own syntax colors, as it holds its accent fills.
    Use an existing palette anchor such as `var(--color-purple)` where the theme's syntax color matches it.
  - Each theme takes the same values item 2 put in that theme's palette in `apps/mobile/src/colors.ts`.
  - Plain CSS in `utilities.css`, next to the prose rules, maps each token class to its color.
    Read the installed package to see whether its class rules come from `createThemeCss` or a shipped stylesheet.
    The app's CSS owns the colors either way, and nothing is injected at run time.
  - `.prose-chat-muted` sets every token color to its muted foreground, so reasoning code stays gray (question 4).
  Update `docs/specs/CARDS.md` (§Rendered Markdown).
  State that a fenced block in a known language shows its syntax in color, in every theme, on every app.
  State that a block with no language or an unknown one shows plain, and that reasoning shows code muted.
  Constraints: `markdownToPlainText` and the cards table are unchanged.
  No `dark:` variants and no colors in components.
  Done when:
  - `bunx vitest run --config libs/srs/vitest.config.mjs --configLoader runner` passes;
    `markdown.test.ts` covers a `ts` block's token classes surviving the sanitizer and no `style` attribute;
  - `bunx vitest run --config libs/assistant-react/vitest.config.mjs --configLoader runner` passes;
  - `bun run typecheck` and `bun run check:docs` pass;
  - the human sees colored, readable blocks in card preview, a lesson, and an assistant reply,
    in all four themes, and gray code in reasoning.
  Commit: Highlight code blocks on desktop and web
  Depends on: 1

## Outcome

Fenced code blocks with a known language now show colored tokens everywhere markdown renders:
card preview and lessons and assistant replies on desktop and web (through `markdownToHtml`),
and the phone's card view, lessons, and assistant chat (nested native text runs).
Every built-in language of the bundled `@tanstack/highlight` ships, aliases such as `bash`
resolve, and markup blocks color the scripts and styles inside them.
A block with no language or an unknown one stays plain, assistant reasoning stays muted on desktop,
and token colors come from each theme's palette in all four themes.
The output is classes only: no inline styles, nothing contacts another site, and the sanitizer still
strips both. No stored data changed.
The Android device check passed on the emulator in GitHub Light and GitHub Dark, in a lesson and in an
assistant reply over a mock provider; the Atom One pair was skipped on the phone at the human's request.

Spec: docs/specs/CARDS.md
Review: not run — self-review only, nit 1 (CODE-DOCUMENTATION §Module / Type Orientation: the srs README did not name the new code-highlight seam; fixed)
Change rounds: 0

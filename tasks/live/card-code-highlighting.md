# Card code highlighting

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/DEPENDENCIES.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/ADD-COLOR-THEME.md, docs/specs/CARDS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md
Flow: local

## Intent

Fenced code blocks in rendered markdown show their syntax in color, on desktop, on the web, and on the phone.
Programming decks read poorly as plain monospace today, and Anki users get highlighting from an add-on.

Done when:

- a block fenced with a supported language shows colored tokens in card preview and in lessons;
- the phone's card view and lessons show the same block colored too;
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

## Open questions

- [ ] 1. Which library, and how much bundle size is acceptable? — open
  Proposal: `lowlight` (highlight.js grammars, output as a hast tree), core plus a fixed set of languages.
  One tree feeds both the HTML string on desktop and native text runs on the phone, with no DOM needed.
  highlight.js emits `hljs-*` classes, and it has GitHub and Atom One palettes that match the four themes.
  Shiki is rejected: its default output is inline styles, and its grammars are large.
- [ ] 2. Which languages ship? — open
  Proposal: lowlight's `common` set of widely used languages, such as TS, JS, Python, Rust, Go, SQL, shell, and JSON.
- [ ] 3. What does a block with no language or an unknown one show? — open
  Proposal: plain, as today; auto-detection is slow and often wrong on short snippets.
- [ ] 4. Do assistant messages highlight too, or cards only? — open
  Proposal: both, on desktop and on the phone, since they share the renderer.
  A streaming reply re-highlights on each update; the question is whether that cost is acceptable.
- [ ] 5. Are card preview and lessons the only places on desktop that highlight? — open
  At `5b8f231b`, preview and lessons both render through `LessonCardFieldMarkdown`; the editor shows raw text.

## Plan

To be written once the open questions are answered.

## Outcome

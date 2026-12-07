# Card code highlighting

Code blocks render today, but as plain monospace text without colors.
Desktop and web render through `markdownToHtml` in `libs/srs/src/lib/markdown.ts` (`marked`, then DOMPurify).
The phone renders `marked` tokens to native views in `apps/mobile/src/cards/card-markdown.tsx`.
No stored data changes: the language is already the fence's info string, such as a block fenced as `ts`.

## Shape

- A highlighter that runs offline, bundled with the app; nothing loads from the network.
- Output is classes the sanitizer keeps, colored by theme tokens; inline styles are removed by design
  (`docs/specs/CARDS.md` §Rendered Markdown).
- Every color theme, light and dark, needs readable token colors.
- The phone needs its own path: highlighted spans as native text runs.
  It can share the tokenizer if that runs in React Native.

## Open questions

- Library and bundle size: a small core with a few registered languages, or lazy-loaded grammars.
- Which languages ship, and what a block with no language or an unknown one shows (plain, or auto-detected).
- Assistant messages share `markdownToHtml`; highlight there too, or cards only.
- Whether the card editor's preview and the lesson view are the only places that highlight.

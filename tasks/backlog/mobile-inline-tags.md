# Inline HTML tags on the phone

Card markdown on desktop passes inline HTML through DOMPurify (`libs/srs/src/lib/markdown.ts`),
so `H<sub>2</sub>O` and `<ruby>漢字<rt>かんじ</rt></ruby>` already render there.
The phone strips every tag (`stripTags` in `apps/mobile/src/cards/card-markdown.tsx`):
the same cards read `H2O` and `漢字かんじ`.
Japanese and chemistry decks need these tags after import (`tasks/backlog/anki-import.md`).

## Decided

- The phone renders `ruby`, `rt`, `rp`, `sub`, `sup`, and `u`.
- Other HTML stays as it is: rendered on desktop, shown as text on the phone.

## Shape

- `u`: an underline on nested text.
- `sub` and `sup`: smaller nested text, shifted down or up.
  React Native text has no baseline shift, so it is an inline view.
- `ruby`: a two-row inline view, the reading over the base text.
  Line height and wrapping need care.

## Open questions

- Whether this set becomes the documented tags both platforms support, with other HTML officially unsupported.
  Desktop renders any sanitized HTML today (tables, `details`, `div`).
- Import turns Anki's furigana (`漢字[かんじ]`, shown through `{{furigana:Field}}`) into `ruby`.
  Whether the editor offers the bracket form too.

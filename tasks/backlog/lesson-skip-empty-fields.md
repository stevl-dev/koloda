# Skip empty fields in lessons

Optional fields accept an empty value (`docs/specs/CARDS.md`).
A lesson still renders every layout item, whatever the card holds
(`libs/srs-react/src/lib/lessons/lesson-card-field.tsx`, `apps/mobile/src/lesson/card-fields.tsx`).

| Operation | Field empty on the card |
| --- | --- |
| display | An empty block that still takes spacing |
| reveal | An empty block after submit |
| type | An input with nothing to match: any answer is wrong, the correct value shows blank, and it can take focus |

Anki covers this with conditional template sections (`{{#Field}}…{{/Field}}`).

## Shape

- A layout item whose field value is empty or only whitespace is not rendered for that card.
- It takes no first-input focus and is nothing to submit.
- If only display items remain, the card is treated as already submitted, as `docs/specs/LESSONS.md`
  (§Field Operations) says for an all-display layout.
- Preview follows the same rule, since it renders as a lesson does (`docs/specs/CARDS.md` §Card Preview).
- A fixed rule, not a template option: no new key in template JSON, which card variants are likely to reshape.
  Only rendering changes, on desktop, web, and the phone.

## Open questions

- Whether a card can end up with no layout item at all, and what it shows then.
  Required fields cannot be empty, so this needs a template with only optional fields.

# Skip empty fields in lessons and preview

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/LESSONS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md
Flow: local

## Intent

A lesson and a card preview skip a layout item whose field is empty on that card,
on desktop, on the web, and on the phone.
Optional fields accept an empty value (`docs/specs/CARDS.md`), yet every layout item renders today:
an empty display or reveal item leaves a gap, and an empty type item asks for an answer that does not exist.
Anki covers this with conditional template sections (`{{#Field}}…{{/Field}}`).

Done when:

- a layout item whose field value is empty or only whitespace on the card is not shown, before or after submit;
- such an item takes no first-input focus and is nothing to submit;
- when only display items remain shown, the card counts as already submitted and the grades appear at once,
  as for an all-display layout;
- preview follows the same rule, since it renders as a lesson does (`docs/specs/CARDS.md` §Card Preview);
- `docs/specs/LESSONS.md` (§Field Operations) says all of the above.

Provenance: the backlog brief `tasks/backlog/lesson-skip-empty-fields.md`, read at `main` `0b49c73d`.

## Scope

In:

- **One rule, in the shared lesson state.**
  `createLessonCardForm` in `libs/srs-react/src/lib/lessons/lesson-reducer.ts` is the one home for a shown card's
  starting form; lessons and both previews build their form there.
  It reads only the template today, so it decides `isSubmitted` and `firstInputFieldId` from every layout item.
  It gains the card, and a shared predicate for "this item is shown on this card" decides both from shown items.
  The predicate is exported through `@koloda/srs-react/lesson-state`, so the phone uses the same one.
- **Desktop and web rendering.**
  `LessonStudying` (`libs/srs-react/src/lib/lessons/lesson-studying.tsx`) and `CardPreview`
  (`libs/srs-react/src/lib/cards/card-preview.tsx`) map every layout item to `LessonCardField`;
  they skip the items the predicate hides.
- **Phone rendering.**
  `CardFields` (`apps/mobile/src/lesson/card-fields.tsx`) renders lessons and the phone's card preview;
  it skips the same items.
- **A fixed rule, not a template option.**
  No new key in template JSON, which card variants are likely to reshape; no host, Rust, or schema change.
- **Tests**: `createLessonCardForm` cases in `lesson-reducer.test.ts`, a rendering case on desktop and on the phone
  (`lesson-screen.test.tsx`).
- **Docs**: `docs/specs/LESSONS.md` (§Field Operations); a device check in `apps/mobile/README.md` (§Device checks).

Out:

- A per-template or per-field switch for the rule.
- Emptiness rules anywhere else: the cards table, card details, the editor, the assistant.
- Typed-answer comparison and diffing (the backlog item `typed-answer-diff`).

## Open questions

- [ ] 1. A card whose layout items are all skipped (a template of only optional fields, all empty on the card):
  what does it show? Required fields cannot be empty, so only such a template reaches this case. — open

## Plan

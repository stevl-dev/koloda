# Skip empty fields in lessons and preview

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/LESSONS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md
Flow: local

## Intent

A lesson and a card preview skip a display or reveal item whose field is empty on that card,
on desktop, on the web, and on the phone.
Optional fields accept an empty value (`docs/specs/CARDS.md`), yet every layout item renders today,
so an empty display or reveal item leaves a gap.
A type item on a text field stays: typing nothing is the right answer to an empty value (question 2).
Anki covers this with conditional template sections (`{{#Field}}…{{/Field}}`).

Done when:

- a display or reveal item whose field value is empty or only whitespace on the card is not shown,
  before or after submit; so is a type item on a markdown field, which behaves like reveal;
- a type item on a text field is shown and answered as today, whatever its value;
- when only display items remain shown, the card counts as already submitted and the grades appear at once,
  as for an all-display layout; a card with no item shown is blank, with the grades (question 1);
- preview follows the same rule, since it renders as a lesson does (`docs/specs/CARDS.md` §Card Preview);
- `docs/specs/LESSONS.md` (§Field Operations) says all of the above.

Provenance: the backlog brief `tasks/backlog/lesson-skip-empty-fields.md`, read at `main` `0b49c73d`.

## Scope

In:

- **One rule, in the shared lesson state.**
  `createLessonCardForm` in `libs/srs-react/src/lib/lessons/lesson-reducer.ts` is the one home for a shown card's
  starting form; lessons and both previews build their form there.
  It reads only the template today, so it decides `isSubmitted` from every layout item.
  It gains the card, and a shared predicate for "this item is shown on this card" decides it from shown items.
  `firstInputFieldId` does not change: the predicate never hides a text type item.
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
- Typed-answer comparison and diffing (the backlog item `typed-answer-diff`),
  including a visible marker for an empty value in the result after submit (question 2).

## Open questions

- [x] 1. A card whose layout items are all skipped (a template of only optional fields, all empty on the card):
  what does it show? Required fields cannot be empty, so only such a template reaches this case. —
  A blank card, already submitted, with the grades shown, as for an all-display layout. No new copy.
- [x] 2. Is a text field's type item skipped when the field is empty? —
  No: it stays, and the empty result's display is left to `typed-answer-diff`.
  The brief said an empty type item can only be answered wrong. It is not so:
  `isTypedAnswerCorrect` (`libs/srs/src/lib/lessons.ts`) trims both sides, so a blank answer to an empty value
  matches and shows as correct.
  Kept, it asks a real question: the user types nothing, for example "no irregular plural".
  Skipped, the input itself would give that answer away.
  After submit, the result is hard to read either way: a blank match shows an empty green line,
  and a wrong answer shows red text over an empty correct value.
  A markdown type item behaves like reveal, so it is skipped with display and reveal.

## Plan

- [x] 1. Skip empty layout items in lessons and preview on desktop and web
  Goal: A display or reveal item whose field value is empty or only whitespace on the card is not rendered,
  in a lesson and in card preview, before or after submit; nor is a type item on a markdown field.
  A type item on a text field is always rendered: typing nothing is the right answer to an empty value.
  Add a predicate in `libs/srs-react/src/lib/lessons/lesson-reducer.ts` that says whether a layout item is shown
  on a card: it has a field, and either it is a type item on a text field or `card.content[field.id]?.text`
  holds more than whitespace.
  Export it through `libs/srs-react/src/lesson-state.ts`.
  `createLessonCardForm(template)` becomes `createLessonCardForm(template, card)`:
  `isSubmitted` starts true when no shown item is reveal or type. `firstInputFieldId` is unchanged.
  Update its two callers (`lesson-reducer.ts` `moveToNextCard`, `libs/srs-react/src/lib/cards/card-preview-reducer.ts`).
  `LessonStudying` and `CardPreview` skip hidden items when they map the layout.
  The card with no shown item behaves as question 1 answers.
  Update `docs/specs/LESSONS.md` (§Field Operations): the skip rule, its whitespace test, that a text type item
  is kept, and that the all-display rule counts shown items only.
  Constraints: no template JSON key, no host or Rust change. Keep the existing `WHY:` comments true;
  the `INVARIANT:` on `createLessonCardForm` stays.
  Done when: `createLessonCardForm` cases in `lesson-reducer.test.ts` cover an empty reveal item beside display
  items (submitted at once), an empty markdown type item (submitted at once), an empty text type item (still
  focused and to submit), a whitespace-only value, and a non-empty optional field (unchanged);
  a desktop rendering test shows an empty reveal item is not rendered and an empty text type item keeps its input;
  `bun run check:push` passes.
  Commit: Skip empty layout items in lessons and preview
  Depends on: none

- [x] 2. Skip empty layout items on the phone
  Goal: `CardFields` (`apps/mobile/src/lesson/card-fields.tsx`) skips the items the predicate from item 1 hides,
  in a lesson and in the phone's card preview, so the phone shows a card as desktop does.
  Add a device check in `apps/mobile/README.md` (§Device checks): a card with an empty optional reveal field
  in a lesson and in preview shows no gap, and an empty text type field still asks for an answer.
  The Archive commit adds this check to the `mobile-app` handoff in `tasks/DEFERRED.md`, as one not yet run.
  Constraints: no native change; the phone imports the predicate, it does not restate it.
  Done when: a case in `apps/mobile/src/lesson/lesson-screen.test.tsx` shows an empty reveal field is not
  rendered after submit and an empty text type field keeps its input; `bun run check:push` passes.
  Commit: Skip empty layout items on the phone
  Depends on: 1

## Outcome

Shipped both Plan items.
A lesson and card preview skip a display or reveal item whose field is empty or only whitespace on the card, and a
type item on a markdown field, before and after submit, on desktop, the web, and the phone.
A type item on a text field stays, since typing nothing is the right answer to an empty value (question 2).
When only display items remain shown, the card starts submitted with the grades; a card with nothing shown is blank,
with the grades (question 1).
One predicate in the shared lesson state decides it, and the starting form, the desktop field, and the phone's
fields all read it.
No template key, host, Rust, or schema change.

The approval commit also added an open question to the backlog brief `typed-answer-diff`:
a blank match against an empty value shows an empty green line, and a miss shows red text over an empty value.
Self-review noted one nit, left as is: the phone's reveal test also asserts that Continue is gone, which the reducer
test already covers (`agents/TESTING.md` (§One home per behavior)).
No app ran; the phone's new device check has not run, and `tasks/DEFERRED.md` records it.

Spec: docs/specs/LESSONS.md
Review: not run — self-review only, nit 1 (TESTING §One home per behavior)
Change rounds: 0

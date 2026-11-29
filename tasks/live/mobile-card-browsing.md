# Mobile card browsing

Status: ready
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/specs/CARDS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md
Flow: local

## Intent

Give the phone's card list the browsing tools desktop's table has that a phone can use:
card preview, the due and template filters, and sorting.
`mobile-cards` left them out (its question 2), and `docs/specs/CARDS.md` (§Mobile App) still says mobile has none of
them.

Done when the app does the following; the device checks that confirm it run later, outside this task:

- a card's view previews the card as a lesson shows it, and the preview grades nothing and saves nothing,
  as `docs/specs/CARDS.md` (§Card Preview) says;
- a deck's cards filter by state, by due status, and by template when the deck's cards use more than one, as
  `docs/specs/CARDS.md` (§Table View) says;
- a deck's cards sort by any field position, state, due time, creation time, or update time, either way;
- `docs/specs/CARDS.md` (§Mobile App) states each of these, and no longer lists them among what mobile leaves out.

What the code holds at `2b866cd0`:

- `apps/mobile/src/components/deck-cards.tsx` holds the card list: an add button, a search box, and the state filter as
  chips above a `FlatList`, all in `useState`, so they last while the deck stays open.
  It keeps the card list's default order, which the façade gives oldest first (`ORDER BY created_at`,
  `crates/koloda/src/repo/cards.rs`).
  The route `apps/mobile/src/app/deck/[id]/index.tsx` owns the selection and puts Details in the header.
- `apps/mobile/src/components/card-view.tsx` shows a card with Edit, Reset progress, and Delete.
- `apps/mobile/src/lesson/lesson-card.tsx` renders a lesson card's fields by layout operation, with `TypedAnswer` for a
  `type` field, inside a `SwipeableCard`; it writes through the lesson atoms (`submitLessonCardAtom`,
  `updateLessonCardFormAtom`, `selectLessonGradeAtom`).
- Desktop's preview (`libs/srs-react/src/lib/cards/card-preview.tsx`) is a DOM dialog over `cardPreviewReducer`
  (`card-preview-reducer.ts`), which builds a `LessonContent` with no grades from the card and its template.
  The reducer imports only `@koloda/core-react`, `@koloda/srs`, `immer`, and `lessons/lesson-reducer`.
- Desktop's due filter is inline in `libs/srs-react/src/lib/cards/cards-table.tsx`, as the `dueAt` column's
  `filterFn`: "overdue" is a due time at or before now, "not yet due" is a due time after now or none.
  Its template filter shows only when more than one template is in use.
  `getCardsTableContentColumns` (`cards-table-utility.ts`, DOM-free) labels each field position by its title when the
  templates agree, else `#<n>`.
  Desktop sorts with TanStack Table 9.0.0's `sortFn_text` for content and `sortFn_datetime` for the dates.
- `@koloda/srs-react/cards` (`libs/srs-react/src/cards.ts`) is the DOM-free entry mobile imports; it exports only
  `card-rules.ts` (`CARD_STATES`, `CARD_SYNC_GROUPS`, `cardFieldText`).

## Scope

In:

- A Preview action on the card view, opening a preview screen (question 1).
- A "Filter and sort" screen reached from the deck's cards, holding the state filter (moved from the chips), the due
  filter, the template filter, and the sort (question 3).
- Sorting by any field position, state, due time, creation time, or update time, ascending or descending (question 2).
- Moving the DOM-free rules both apps need into `@koloda/srs-react/cards`: `cardPreviewReducer`, the due filter
  predicate, and `getCardsTableContentColumns`; desktop imports them from there.
- The Russian strings for each new message.
- Updating `docs/specs/CARDS.md` and `apps/mobile/README.md` (§Device checks) with each change.
- At Archive, widen the `tasks/DEFERRED.md` handoff "build the mobile app at the tip and run the device checks" to the
  checks this task adds or changes.

Out:

- Preview from the card list; tap and long press there keep opening and selecting (question 1).
- The table view, the stack view, column choices, and pagination.
- Editing a card from a lesson, moving cards between decks, changing a card's template, and inserting images.
- A façade change: everything here works on the cards and templates the screens already read.
- iOS.
- Running the device checks.

## Open questions

- [x] 1. Where does card preview open on mobile: the card view only, or the card list too? — the card view only,
  decided 2026-11-29.
  Rows in the list keep tap to open and long press to select.
- [x] 2. What can the card list sort by: desktop's set, the shown fields with the dates, or the dates and state only?
  — desktop's set, decided 2026-11-29: any field position, state, due time, creation time, and update time,
  ascending or descending.
  With no sort chosen, the list keeps its order, oldest first.
- [x] 3. Where do the sort and filter controls go: a screen of their own, or inline above the list? — a "Filter and
  sort" screen of their own, decided 2026-11-29.
  The search stays above the list; the button that opens the screen says how many filters are on.

## Plan

- [x] 1. Preview a card on mobile
  Goal: the card view (`apps/mobile/src/components/card-view.tsx`) gets a Preview action beside Edit.
  It opens a new route, `apps/mobile/src/app/deck/[id]/card/[cardId]/preview.tsx`, that renders the card against its
  own template as a lesson does, by `docs/specs/CARDS.md` (§Card Preview): display fields show, reveal fields show
  after submit, and a text field whose operation is `type` takes a typed answer and compares it as a lesson does.
  Tapping the card or Continue submits; a card with a typed answer submits from the keyboard's return key, and a tap
  beside its input only closes the keyboard, as in a lesson.
  After submit the preview shows no grades and no swipe, writes no review, and saves nothing typed; back returns to
  the card view.
  Export `card-preview-reducer.ts` from `@koloda/srs-react/cards` (`libs/srs-react/src/cards.ts`); the file and its
  tests stay where they are, and desktop's `card-preview.tsx` keeps its relative import.
  The preview holds its state in `cardPreviewReducer` through `useReducer`, not in the lesson atoms, so a preview
  never touches a running lesson.
  Extract the field list from `apps/mobile/src/lesson/lesson-card.tsx` into a component that takes the
  `LessonContent` and `onSubmit` and `onChange` callbacks, and use it in both the lesson card and the preview, so
  the two render fields one way.
  The preview reads the card from its deck's cards query, as the card view does, and its template through
  `getTemplateQuery`.
  A card deleted on another device says it no longer exists, as the card view does; a missing template says so.
  Add the messages with their Russian strings, and update `docs/specs/CARDS.md` (§Mobile App): the card view
  previews the card, and preview leaves the "has no" line.
  Add a device check to `apps/mobile/README.md` (§Device checks).
  Constraints: `apps/mobile`, `libs/srs-react/src/cards.ts`, `libs/srs-react/src/lib/cards/card-preview*.ts*`.
  No façade change.
  Done when: component tests cover a reveal field hidden until Continue and shown after, a display field shown
  throughout, a typed answer marked correct and one marked incorrect with the correct value, no write mutation
  called, a deleted card, and a missing template; the lesson screen's tests still pass; `bun run check:push` passes.
  Commit: Preview a card on mobile
  Depends on: none

- [ ] 2. Filter a deck's cards on mobile by due status and template
  Goal: the deck's cards (`apps/mobile/src/components/deck-cards.tsx`) lose the state chips and gain a
  "Filter and sort" button beside the search, which says how many filters are on.
  It opens a new route, `apps/mobile/src/app/deck/[id]/filters.tsx`, with three groups of checkboxes:
  state (the chips' choices), due status ("Overdue" and "Not yet due"), and template, shown only when the deck's
  cards use more than one template, listing those templates by title.
  Each group with nothing chosen lets every card through; within a group, any chosen value matches; the list applies
  the groups and the search together, as now, and says so when no card matches.
  "Reset" clears the filters.
  Move the due filter's rule out of the `dueAt` column's `filterFn` in
  `libs/srs-react/src/lib/cards/cards-table.tsx` into `card-rules.ts`, as a function of the card, the two choices,
  and the time now; desktop's `filterFn` calls it, and mobile uses it from `@koloda/srs-react/cards`.
  An untouched card has no due time and matches "Not yet due", not "Overdue" (CARDS.md §Table View).
  The filters last while the deck's cards stay open, as the search does: the two routes share them through a store
  keyed by deck id that the deck's cards route clears when it unmounts.
  Read the installed `jotai` for how to key an atom by id before relying on it.
  The selection rule stays: the count and the delete cover only the selected cards the filters and search show.
  Add the messages with their Russian strings, and update `docs/specs/CARDS.md` (§Mobile App): the filters are on a
  screen of their own, the due and template filters join the state filter, and they leave the "has no" line.
  Update the search and filter device check in `apps/mobile/README.md` (§Device checks) for the new screen.
  Constraints: `apps/mobile`, `libs/srs-react/src/lib/cards/card-rules.ts`, `libs/srs-react/src/lib/cards/cards-table.tsx`.
  Done when: a unit test covers the due rule for an overdue card, a card due later, and an untouched card under each
  choice; component tests cover each filter group, two groups together with the search, the template group hidden for
  one template, Reset, the button's count, the filters kept after going back from the filter screen, and a hidden
  selected card left out of the count; desktop's cards table tests still pass; `bun run check:push` passes.
  Commit: Filter a deck's cards on mobile by due status and template
  Depends on: none

- [ ] 3. Sort a deck's cards on mobile
  Goal: the "Filter and sort" screen gets a sort group above the filters: one choice among the default order, each
  field position, state, due time, creation time, and update time, and a direction, ascending or descending.
  Field positions are labeled as desktop's content columns are: move `getCardsTableContentColumns` from
  `cards-table-utility.ts` behind `@koloda/srs-react/cards`, with desktop importing it from there.
  A field sorts by the text the list shows (`cardFieldText`), as desktop's search and sort do.
  Match desktop's order: read TanStack Table 9.0.0's `sortFn_text`, `sortFn_datetime`, and how its sorted row model
  places an empty value (`sortUndefined`) in `node_modules/@tanstack/table-core`, and order text, dates, a missing due
  time, and ties the same way; state sorts by its number.
  The sort lasts while the deck's cards stay open, in the store item 2 added; "Reset" clears it with the filters, and
  the button's count includes it.
  Write the sort as a pure function in `apps/mobile/src/components/` beside `deck-cards.tsx`, with unit tests.
  Add the messages with their Russian strings, and update `docs/specs/CARDS.md` (§Mobile App): the list sorts by
  field, state, and time, either way, and sorting leaves the "has no" line.
  Add a device check to `apps/mobile/README.md` (§Device checks).
  Constraints: `apps/mobile`, `libs/srs-react/src/cards.ts`, `libs/srs-react/src/lib/cards/cards-table*.ts*`.
  Done when: unit tests cover each sort key both ways, an untouched card under the due sort, ties keeping the default
  order, and field labels for one template and for two with different titles; a component test sorts the list and
  keeps the sort after going back; `bun run check:push` passes.
  Commit: Sort a deck's cards on mobile
  Depends on: 2

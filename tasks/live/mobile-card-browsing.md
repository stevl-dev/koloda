# Mobile card browsing

Status: draft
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

- [ ] 1. Where does card preview open on mobile: the card view only, or the card list too? — open
- [ ] 2. What can the card list sort by: desktop's set, the shown fields with the dates, or the dates and state only?
  — open
- [ ] 3. Where do the sort and filter controls go: a screen of their own, or inline above the list? — open

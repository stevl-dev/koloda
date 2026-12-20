# Cards audit fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/CARDS.md, docs/specs/LESSON-SESSION.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md
Flow: local

## Intent

Settle every finding of the second cards audit (`cards`, CARD) as one task.

- The report (`cards` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
  The previous cards audit is `tasks/archive/cards-audit.md` (C1–C22, T1, D5); every one of its fixes still holds.
- Since the report, entries, card layouts, and tags have landed (`52da9e28`, `74095516`, `93663c63`).
  Triage checked every finding again at `39bfa2aa`, where this task branches.
  CARD-5 is fixed (`be2d894b`, `media-audit-fixes`); the other eight still hold, and CARD-6 and CARD-9 now reach the
  layout and tag work too.
  Line numbers below are at `39bfa2aa`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

The report's verdict: the cards area is in good shape.
Both hosts' card repositories match rule for rule, the features shipped since the last audit follow the spec, and every
earlier fix holds.

Done when:

- a card preview starts unanswered each time it opens, and keeps what the user typed while the card list refetches;
- the cards table never filters by a template, layout, or tag it no longer offers;
- the phone shows a text field as written and an app-screen link outside assistant replies as its text;
- table search matches what CARDS.md says it matches;
- CARDS.md defines the interval as the column computes it;
- both e2e suites reset a selection of cards and list a deck with its subdecks.

## Scope

In: every finding below except CARD-5.
Out: CARD-5 (fixed); the phone's choice of a deck's own cards or its subdecks (deferred handoff, `tasks/DEFERRED.md:79`);
the phone's bulk-reset and skip-empty-fields device checks (the `apps/mobile` device-check handoff).

### Spec violation

- CARD-1. Spec violation, Should-fix: the preview keeps the revealed answer and the typed text when reopened, on desktop
  and web.
  Decision: fixed by item 1.
  - CARDS.md §Card Preview (`:132-133`): preview "renders the card against its template the same way a lesson does",
    where every card starts unanswered.
  - `libs/srs-react/src/lib/cards/card-preview.tsx:30` keeps the reducer in `CardPreview`, and `:44-46` resets it only
    when the `card` object changes.
    `CardPreview` stays mounted while closed: `cards-table-cell-preview-card.tsx:24`, `card-details.tsx:197`.
  - So after the user reveals the answer and closes the dialog, opening it again shows the answer revealed and the
    typed answer still in its field.
    The phone remounts its preview per route, so it starts fresh: a parity gap too.
- CARD-2. Spec violation, Later: the interval wording does not hold after a reschedule.
  Decision: fixed by item 5.
  - CARDS.md §Table View (`:161`): "the time from the card's last grade to the due time that grade set".
  - The column computes the current `dueAt − lastReviewedAt` (`libs/srs-react/src/lib/cards/cards-table.tsx`), and
    ALGORITHMS.md §Rescheduling moves `due_at` without a grade (`crates/koloda/src/repo/algorithms.rs`), so after a
    reschedule the column shows the time to a due time no grade set.
  - The column's reading is the more useful one; the spec line changes, not the code.
- CARD-3. Spec violation, Later: the phone renders text fields as markdown in previews and lessons.
  Decision: fixed by item 3.
  - `apps/mobile/src/lesson/card-fields.tsx:59` renders every shown non-typed field through `CardMarkdown`; the phone's
    preview uses the same `CardFields` (`apps/mobile/src/components/card-preview.tsx:66`).
  - Desktop shows a text field as written (`libs/srs-react/src/lib/lessons/lesson-card-field-text.tsx:57-61`), and
    LESSON-SESSION.md §Field Operations (`:147`) formats only markdown fields; the phone's card view already tells the
    two apart (`apps/mobile/src/components/card-view.tsx:116-124`).
  - A text field holding `*x*` or `# x` shows differently on the phone.
- CARD-4. Spec violation, Later: the phone shows an app-screen link in a card as a styled link.
  Decision: fixed by item 3.
  - CARDS.md §Rendered Markdown (`:60-61`): "Links to app screens show only in assistant replies … Elsewhere such a
    link shows as its text."
  - `apps/mobile/src/cards/card-markdown.tsx:87-104`: without `resolveAppLink`, a `koloda:` link falls to the generic
    branch and keeps the link color and role, though pressing it does nothing.
    Only the assistant passes a resolver (`apps/mobile/src/components/assistant-chat.tsx:345`); cards, lessons, and
    run activity do not.
  - `apps/mobile/src/cards/card-markdown.test.tsx:101-112` pins it as an inert link.
  - Desktop turns it into plain text (`libs/srs/src/lib/markdown.ts`).
- CARD-5. Spec violation, Later: the phone list showed the image symbol for audio and video.
  Decision: skipped, fixed in `media-audit-fixes` item 7 (`be2d894b`, as MEDIA-8).

### Risk

- CARD-6. Risk, Should-fix: a filter can stay on while its choice is gone.
  Decision: fixed by item 2.
  - `libs/srs-react/src/lib/cards/cards-table-filters.tsx:35` shows the template section only for more than one
    template; the layout section (`:69`) only while some template has several layouts; the tag section (`:93`) only
    while a card has a tag.
    The choices come from the deck's current cards (`cards-table.tsx:101-102`, `useCardsTemplates`).
  - The filter values keep applying whatever is offered (`cards-table.tsx:286-292`).
  - So if the user filters to template A, layout L, or tag T and then deletes the last such cards, removes the tag, or
    edits the template down to one layout, the choice disappears while the filter stays: the table shows fewer rows or
    none, with nothing on screen saying a filter is on, since the desktop filter button shows no count.
  - Triage adds the layout and tag filters, which landed after the report.
- CARD-7. Risk, Later: the preview resets mid-use when the card list refetches.
  Decision: fixed by item 1.
  - `libs/srs-react/src/lib/cards/card-preview.tsx:44-46` and `apps/mobile/src/components/card-preview.tsx:46-48`
    reset on a new `card` object.
  - A refetch builds new card objects (dates defeat structural sharing), so a window-focus refetch, or any card write
    elsewhere, wipes a preview the user is typing into.

### Improvement

- CARD-8. Improvement, Later: bulk reset and the subdecks scope have no end-to-end flow.
  Decision: fixed by item 6.
  - Both suites have card add, edit, delete, images, and table specs (`apps/web-e2e/src`, `apps/electron-e2e/src`),
    but none selects cards and resets them, and none lists a parent deck's cards with its subdecks.
    `deck-nest.spec.ts` (`decks-audit-fixes`) moves and deletes decks; it does not open their cards.
  - The unit and integration tests cover the logic; the missing flow is the host round trip (desktop
    `reset_cards_progress` through NAPI).

### Product decision

- CARD-9. Product decision, Later: table search matches the deck and layout columns.
  Decision: fixed by item 4; search matches card content only (the human, question 1).
  - The deck column (`libs/srs-react/src/lib/cards/cards-table.tsx:131-137`) and the layout column (`:142-148`) do not
    set `enableGlobalFilter: false`, unlike every other column that is not content (`:49`, `:153-260`), so search
    matches deck titles and layout titles.
  - CARDS.md says both "full-text search across the card content" (`:209`) and "Sorting and search use the text the
    cells show" (`:180`); the two disagree for these columns.

### Resolved deferred entries

None. Every `tasks/DEFERRED.md` entry for the cards area is a handoff that needs the apps or a device, and still holds.

## Open questions

- [x] 1. CARD-9: should table search match card content only? — yes; the deck and layout columns get
  `enableGlobalFilter: false`, and CARDS.md §Table View says so, in item 4 (the human)
- [x] 2. Item 6 adds a spec to both e2e suites. May the implementing session run it? — yes, one suite at a time as each
  README says (the human). On 2026-12-20 the human approved running it in that session; a later session asks again
  before it runs it (`AGENTS.md`, Verification).

## Plan

- [x] 1. Start a card preview unanswered each time it opens (CARD-1, CARD-7)
  Goal: on desktop and web, `CardPreview` (`libs/srs-react/src/lib/cards/card-preview.tsx`) resets its reducer to the
  card when `isOpen` turns true, and otherwise only when the card's id or content changes, not on a new object with
  the same values; key the reset on `card.id` and `card.updatedAt` if `updatedAt` moves with every content write.
  The phone's preview (`apps/mobile/src/components/card-preview.tsx`) takes the same id-and-content rule.
  Tests: `card-preview.test.tsx`: reveal, close, reopen, and the answer is hidden and the typed field empty; a rerender
  with an equal new card object keeps the typed text. A phone case in its preview test for the refetch rule.
  Done when: the `srs-react` and `mobile` tests and `bun run check:changed` pass.
  Found while implementing: the rule lives in the shared reducer, which the phone's preview also uses: `cardUpdated` and
  `templateUpdated` restart only on a new id or `updatedAt` (the template's refetch had the same reset), and a new
  `opened` action restarts it. So the reducer tests are its one home, with no phone case.
  Commit: Start a card preview unanswered each time it opens (body: `Escapes: 058068cf`)
  Depends on: none

- [x] 2. Drop table filters whose choice is gone (CARD-6)
  Goal: the cards table (`libs/srs-react/src/lib/cards/cards-table.tsx`) applies, and keeps in its filter state, only
  the template ids, layout ids, and tags that the filter dialog still offers; a value whose choice goes away is
  dropped, so the table and the dialog never disagree.
  Derive the applied values from the offered choices rather than syncing state in an effect, if that keeps the dialog's
  checkboxes right.
  Tests: `cards-table.test.tsx`: filter by a template, then rerender with that template's cards gone, and every
  remaining card shows; the same for a layout and a tag.
  Done when: the `srs-react` tests and `bun run check:changed` pass.
  Commit: Drop table filters whose choice is gone (body: `Escapes: 7d06e341, 74095516, 93663c63`)
  Depends on: none

- [x] 3. Show phone text fields and app links as desktop does (CARD-3, CARD-4)
  Goal: `apps/mobile/src/lesson/card-fields.tsx` renders a shown `text` field as a plain `Text`, as written, and only a
  `markdown` field through `CardMarkdown`; match the card view's text style.
  `apps/mobile/src/cards/card-markdown.tsx` renders a `koloda:` link as its text, with no link color or role, when no
  `resolveAppLink` is given.
  Tests: a `card-fields` or lesson-screen case that a text field holding `*x*` shows the asterisks; update
  `card-markdown.test.tsx:101-112` so `koloda:decks` without a resolver is plain text.
  Done when: the `mobile` tests and `bun run check:changed` pass.
  Commit: Show phone text fields and app links as desktop does (body: `Escapes: 9e3e2672, af5fe19a`)
  Depends on: none

- [x] 4. Keep table search to card content (CARD-9)
  Goal: the deck and layout columns set `enableGlobalFilter: false` (question 1), and CARDS.md §Table View (`:180`)
  says sorting uses the text the cells show and search the text the content columns show. Run `bun run gen:help`.
  Tests: a `cards-table.test.tsx` case that a search for a deck's title, in the subdecks list, matches no card whose
  content lacks it, and the same for a layout title.
  Done when: the `srs-react` tests, `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Keep table search to card content
  Depends on: none

- [x] 5. Define a card's interval by its due time (CARD-2)
  Goal: CARDS.md §Table View (`:161`) reads "interval: the time from the card's last grade to its due time".
  Run `bun run gen:help`.
  Constraints: docs only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Define a card's interval by its due time
  Depends on: none

- [x] 6. Add bulk reset and subdecks flows to both e2e suites (CARD-8)
  Goal: in `apps/web-e2e/src` and `apps/electron-e2e/src`, mirrored flow for flow and using the shared helpers
  (`libs/e2e`): select graded cards in the table and reset them, and see their state go back to new; list a parent
  deck's cards with its subdecks and see a subdeck's card with its deck column.
  Put them in `cards-table.spec.ts`, or a new spec if that one would grow past one flow per concern.
  Constraints: no sync flow.
  Done when: both specs pass, each run alone (question 2), and `bun run check:changed` passes.
  Found while implementing: the flows went into `cards-table.spec.ts` on both hosts; each passed run alone, and so did
  the whole spec with `card-delete.spec.ts`.
  The table's select-all and row checkboxes have no accessible name (`cards-table-header-select.tsx`,
  `cards-table-cell-select.tsx`); item 7 names them.
  Commit: Add bulk reset and subdecks flows to both e2e suites
  Depends on: none

- [x] 7. Name the cards table's select checkboxes
  Goal: the select-all checkbox reads "Select all cards on this page", and each row's reads "Select card: <the card's
  first field as the list shows it>", or "Select card" when that field is empty; English and Russian catalogs, the
  translations approved by the human. The e2e reset flow finds select-all by its name.
  The field goes on one line, whitespace runs made one space, and is cut to 64 characters with the ellipsis, counted
  by code point (the human).
  Tests: `cards-table.test.tsx` cases for the three names and for a long, multi-line field.
  Done when: the `srs-react` tests, the reset flow on both hosts, `bun run check:i18n`, and `bun run check:changed`
  pass.
  Commit: Name the cards table's select checkboxes (body: `Escapes: 3eb016f9`)
  Depends on: 6

## Outcome

All 8 open findings are settled, plus one found while implementing; CARD-5 was already fixed (`be2d894b`), and nothing
is left for `tasks/DEFERRED.md`.

- A card preview starts unanswered each time it opens, and keeps what the user typed while the card list or the
  template refetches; the rule lives in the shared preview reducer, so the phone has it too (CARD-1, CARD-7).
- The cards table applies, and the filter dialog shows, only the template, layout, and tag values still offered
  (CARD-6, with the layout and tag filters that landed after the report).
- The phone shows a text field as written and formats only a markdown field; an app-screen link outside assistant
  replies shows as its text (CARD-3, CARD-4).
- Table search matches card content only, not deck or layout titles, and CARDS.md §Table View says so (CARD-9, the
  human's answer); the interval is defined as the time from the last grade to the due time (CARD-2).
- Both e2e suites reset a selection of cards and list a deck with its subdecks (CARD-8); each flow passed on web and
  desktop.
- The table's select checkboxes have names: "Select all cards on this page", and "Select card: <first field>" cut to 64
  characters (item 7, the human's request and translations).

Spec: docs/specs/CARDS.md
Review: none
Change rounds: 2

# Cards table scheduling columns

Status: done
Guides: docs/specs/CARDS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/IMPLEMENTATION-PLAN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/HOST-COMMANDS.md, agents/ADD-HOST-COMMAND.md, crates/koloda-host/README.md
Flow: local

## Intent

Users find cards to rewrite by sorting on lapses, difficulty, or time spent, as Anki's browser lets them.
The cards table shows content, state, and due time, plus hidden creation and update times
(`docs/specs/CARDS.md` §Table View), and has no scheduling columns.

Done when the cards table offers these columns, hidden at first like the time columns, each sortable:

- lapses
- review count
- difficulty
- stability
- interval: the time from the last grade to the due time it set
- total time spent on the card's reviews, and the average per review

From the brief `tasks/backlog/cards-table-scheduling-columns.md`, read at `main` `80c2889c`.

## Scope

In:

- The new columns in `libs/srs-react` `cards-table.tsx`, with their headers, cells, and sort, in every locale.
- A per-card review totals read for a deck on both hosts: `libs/db-sqlite` (web) and `crates/koloda` (desktop),
  with the host command that carries it on native hosts, and its query on web and desktop.
- `docs/specs/CARDS.md` §Table View.

Out:

- Any data or schema change.
  Lapses, review count (`reps`), difficulty, and interval (`scheduled_days`) are on each card row the table already loads.
  Time is the `time` column of the card's reviews.
- Editing any scheduling number.
- Leech marking (backlog `leech-detection`).
- A retrievability column: it changes with time and needs the preset's weights.
- Filters on the new columns, such as "lapses at least N".
- The phone's sort; the read's host command is there, but no phone screen calls it.

Facts found at `80c2889c`:

- The columns are TanStack accessors in `libs/srs-react/src/lib/cards/cards-table.tsx`; hidden-at-first columns are
  set in its initial `columnVisibility` state, and `cards-table-hook.ts` registers the sort functions.
- Both hosts read a deck's cards with one `SELECT … FROM cards WHERE deck_id = ?`
  (`libs/db-sqlite/src/lib/cards.ts` `getCards`, `crates/koloda/src/repo/cards.rs` `get_cards`).
- Reviews carry `time`, capped at an hour when recorded (`docs/specs/STATISTICS.md` §Time), and `is_ignored`;
  statistics and today's totals leave ignored reviews out.
- Resetting progress removes the card's reviews and zeroes its scheduling fields (`docs/specs/CARDS.md` §Resetting Progress).
- The installed `ts-fsrs` floors a learning step's minutes to whole days,
  so a card in a learning or relearning step shorter than a day has `scheduled_days` 0.
- The phone already has a "Filter and sort" screen (`apps/mobile/src/components/sort-cards.ts`),
  sorting by field position, state, due time, creation time, or update time (`docs/specs/CARDS.md` §Mobile App).

## Open questions

- [x] 1. Are stability and retrievability worth columns too, or only noise? — Stability yes, it is on the card row. Retrievability no: it changes with time and needs the preset's weights.
- [x] 2. What does an untouched card show in these columns (a dash, or 0), and where does it sort? — A dash, sorted last in both directions.
- [x] 3. Do filters follow, such as "lapses at least N"? — No, out of this task.
- [x] 4. Does the phone's sort gain the new orders too? — No, out of this task, as the brief scoped it.
- [x] 5. How does the time aggregate reach the table: new fields on the card read, or a second read by card
  (a new host command, deck id → per-card total time and review count)? — A second read by card, with its own host command.
  The card read and its other callers stay as they are.
- [x] 6. What does interval show for a card in a learning step shorter than a day, where `scheduled_days` is 0:
  0 days, a dash, or the time from the last grade to the due time? — The time from the last grade to the due time,
  for every graded card, so learning cards do not all show 0.
- [x] 7. Do ignored reviews count toward time spent and its average, as they do not in statistics? — No, as in statistics.
- [x] 8. Is "review count" the card's `reps`, or the number of its review rows? — The card's review rows that are not ignored, from the same read as time spent, so the count and the average agree.

## Plan

- [x] 1. Add a per-card review totals read for a deck on both hosts
  Goal: Add a read that returns, for one deck, each card's review count and total review time,
  so the cards table can show and sort them.
  It takes `GetCardsParams` (`deckId`) and returns one row per card of the deck that has at least one counted review:
  `cardId`, `count` (the number of its reviews), and `time` (the sum of their `time`, in milliseconds).
  Reviews with `is_ignored` set are left out, as statistics leaves them out (`docs/specs/STATISTICS.md`).
  A card with no counted review has no row.
  - `libs/srs` (`src/lib/reviews.ts`): the row schema and type, exported from the package index.
  - `libs/db-sqlite`: `getCardReviewTotals(db, { deckId })`, next to `getReviews`, one grouped query joining
    `reviews` to `cards` on the deck.
  - `crates/koloda`: the result type in `src/domain/reviews.rs` with the `ts` derive, and
    `repo::reviews::get_card_review_totals(db, deck_id)` with the same SQL.
  - `crates/koloda-host`: `get_card_review_totals(GetCardsParams) -> Vec<…>, sync: false, Renderer`;
    run `bun run gen:host-types`; add the generated type and its Zod twin to `generated-types.test.ts`.
  - `libs/core-react`: `getCardReviewTotalsQuery` in `Queries`, keyed `queryKeys.reviews.deckTotals({ deckId })`
    under the `reviews` prefix, so the `reviews` kind refreshes it (`docs/decisions/CACHE-REFRESH.md`):
    a lesson's close, delete, reset, and sync already name that kind.
    Check that the new key cannot collide with `queryKeys.reviews.card`.
  - Wire the query on web (`apps/web/src/app/queries.ts`) and desktop (`apps/electron-react/src/app/queries.ts`).
    The phone and the design-system app pick their `Queries` and need no entry.
  Constraints: no schema change; do not change the card read or `Card`.
  Follow `agents/ADD-HOST-COMMAND.md`.
  The read's boundary cases (no reviews, ignored reviews only, another deck's reviews, several cards)
  go under `crates/koloda/tests/repo-cases/` with an adapter on both hosts, if the operation fits its README;
  otherwise as twin tests in `crates/koloda/tests/integration/reviews_integration_tests.rs` and the
  `libs/db-sqlite` reviews integration test.
  Done when: `bun run check:push` passes, including `check:host-types`; the new cases pass on both hosts.
  Commit: Add a per-card review totals read for a deck
  Depends on: none

- [x] 2. Add scheduling columns to the cards table
  Goal: Add seven columns to the cards table in `libs/srs-react/src/lib/cards/cards-table.tsx`,
  after the due time column, each hidden at first in the initial `columnVisibility`, sortable, and out of the search
  (`enableGlobalFilter: false`):
  - Lapses: `card.lapses`.
  - Reviews: the card's `count` from item 1's read.
  - Difficulty and Stability: the card's values, with two decimals, as the card details view shows them.
  - Interval: the time from `lastReviewedAt` to `dueAt`, written as the lesson's grade buttons write an interval
    (`formatDistanceStrict` with the interface's date-fns locale, `lesson-card-grades.tsx`);
    it sorts by that length in milliseconds.
  - Time spent: the total `time` in minutes, and Average time: `time / count` in seconds,
    with the number formats and strings of the statistics time section (`statistics-time.tsx`).
  An untouched card shows a dash in all seven and sorts last in both directions:
  its accessor returns `undefined` and the columns set the installed TanStack Table's `sortUndefined: "last"`.
  A graded card with no row in the read shows 0 reviews and 0 time, and a dash for its average.
  The table reads the totals with `getCardReviewTotalsQuery({ deckId })` and looks them up by card id;
  while they load, the three review columns show a dash.
  Add the headers to every locale catalog, and update `docs/specs/CARDS.md` §Table View with the columns,
  what an untouched card shows, and how it sorts; in §Scheduling Data, say the table shows these fields.
  Constraints: `libs/srs-react` and the spec only; read the installed `@tanstack/react-table` 9 types for
  `sortUndefined` and the sort functions before relying on them.
  Done when: `cards-table.test.tsx` covers showing a new column, its cells for an untouched and a graded card,
  and sorting by one of them with an untouched card last both ways; `bun run check:push` passes;
  the human checks the columns on desktop and web (`agents/VERIFY.md`).
  Commit: Add scheduling columns to the cards table
  Depends on: 1

## Outcome

Shipped both Plan items, plus a commit that regenerates the help corpus after the spec change.
The cards table has seven hidden, sortable columns: lapses, reviews, difficulty, stability, interval, time spent,
and average time.
An untouched card shows a dash in each and sorts last in both directions (question 2).
Reviews and the two time columns come from a new per-card review totals read for a deck, on web and on desktop
through the `get_card_review_totals` host command; it leaves out ignored reviews (questions 5, 7, 8).
Its cases are shared repository cases, run over both hosts.
Interval is the time from the last grade to the due time, worded as the lesson's grade buttons word it (question 6).
Time spent shows minutes with one decimal and average time seconds with one decimal, with the statistics strings;
the human kept these as they are.
No schema change; the phone's sort is unchanged (question 4).

The first `check:push` run failed once in the phone's `deck-details.test.tsx`, a test this change does not touch;
it passed alone and on the next full run.
No app ran; `tasks/DEFERRED.md` records the unrun checks.

Spec: docs/specs/CARDS.md
Review: not run — self-review only, none
Change rounds: 0

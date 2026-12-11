# Cards table scheduling columns

Status: draft
Guides: docs/specs/CARDS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/IMPLEMENTATION-PLAN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/RUST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/HOST-COMMANDS.md, crates/koloda-host/README.md
Flow: local

## Intent

Users find cards to rewrite by sorting on lapses, difficulty, or time spent, as Anki's browser lets them.
The cards table shows content, state, and due time, plus hidden creation and update times
(`docs/specs/CARDS.md` §Table View), and has no scheduling columns.

Done when the cards table offers these columns, hidden at first like the time columns, each sortable:

- lapses
- review count
- difficulty
- interval: the days from the last grade to the due time it set
- total time spent on the card's reviews, and the average per review

From the brief `tasks/backlog/cards-table-scheduling-columns.md`, read at `main` `80c2889c`.

## Scope

In:

- The new columns in `libs/srs-react` `cards-table.tsx`, with their headers, cells, and sort, in every locale.
- The review-time aggregate on both hosts: `libs/db-sqlite` (web) and `crates/koloda` (desktop and phone),
  with the host command that carries it on native hosts.
- `docs/specs/CARDS.md` §Table View.

Out:

- Any data or schema change.
  Lapses, review count (`reps`), difficulty, and interval (`scheduled_days`) are on each card row the table already loads.
  Time is the `time` column of the card's reviews.
- Editing any scheduling number.
- Leech marking (backlog `leech-detection`).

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

- [ ] 1. Are stability and retrievability worth columns too, or only noise? — open
- [ ] 2. What does an untouched card show in these columns (a dash, or 0), and where does it sort? — open
- [ ] 3. Do filters follow, such as "lapses at least N"? — open
- [ ] 4. Does the phone's sort gain the new orders too?
  Yes adds `apps/mobile` to Scope and `apps/mobile/README.md`, `docs/decisions/MOBILE-HOST.md` to Guides. — open
- [ ] 5. How does the time aggregate reach the table: new fields on the card read, or a second read by card
  (a new host command, deck id → per-card total time and review count)? — open
- [ ] 6. What does interval show for a card in a learning step shorter than a day, where `scheduled_days` is 0:
  0 days, a dash, or the time from the last grade to the due time? — open
- [ ] 7. Do ignored reviews count toward time spent and its average, as they do not in statistics? — open
- [ ] 8. Is "review count" the card's `reps`, or the number of its review rows? — open

## Plan

To be written once the open questions are answered.

## Outcome


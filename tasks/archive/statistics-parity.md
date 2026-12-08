# Statistics parity with Anki

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/RUST.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/STATISTICS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, agents/ADD-ASSISTANT-TOOL.md, crates/koloda-host/README.md, libs/native-host/README.md
Flow: local

## Intent

The Statistics page shows the figures Anki users judge their progress by and the page lacks today.
Today it has activity, retention, forecast, collection, and time sections (`docs/specs/STATISTICS.md`).

Everything comes from columns already stored on `cards` and `reviews`: no schema change, no new synced kind,
no new setting.

Done when, on desktop and in the web demo, the page also shows:

- distributions over the cards in review: interval, stability, difficulty, and retrievability;
- the grade counts split by the card's state before the grade;
- reviews and retention by hour of the day;
- cards added per learning day;
- a forecast longer than 30 days, and the overdue backlog;

and `docs/specs/STATISTICS.md` describes them.

Provenance: the backlog brief `tasks/backlog/statistics-parity.md`, read at `main` `3fd598cb`.

## Scope

In:

- **Distributions** over the cards in review: interval (`cards.scheduled_days`), stability, difficulty,
  and retrievability.
  Retrievability is computed per card from its memory state and `last_reviewed_at`, with its preset's FSRS weights.
- **Answer buttons by state**: the grade counts split by the card's state before the grade.
  The retention section shows the grade counts overall today.
- **Hourly breakdown**: reviews and retention by hour of the day.
- **Cards added**: new cards per learning day over the period, from `cards.created_at`.
- **Longer forecast**: today the forecast covers the next 30 learning days.
  Longer spans, and the overdue backlog.
- Both read paths: `crates/koloda/src/repo/statistics.rs` (desktop, and the phone's assistant through the façade)
  and `libs/db-sqlite/src/lib/statistics.ts` (web), with the domain twins `crates/koloda/src/domain/statistics.rs`
  and `libs/srs/src/lib/statistics.ts`.
- The page: `libs/srs-react/src/lib/statistics/`.
- `docs/specs/STATISTICS.md`.

Out:

- A Statistics page on the phone; that is the backlog item `mobile-statistics`.
- Any schema change or new stored column.
- True retention split into young and mature reviews.
  It waits for a configurable maturity option: the backlog item `statistics-maturity-retention`.
  The collection section keeps its young and mature card counts.

## Open questions

- [x] 1. Which figures follow the deck filter and the period?
  The forecast and the collection follow only the deck filter today.
  — Every new figure follows the deck filter.
  Grades by state, the hourly breakdown, and cards added follow the period.
  The distributions, the longer forecast, and the overdue backlog describe the cards now and do not.
- [x] 2. Retrievability uses each card's own deck preset; with All decks, that mixes presets in one chart.
  Which weights apply?
  — Each card's own deck preset, also with All decks.
  The chart shows each card's own retrievability.
- [x] 3. Where are the distributions computed: in TS from per-card rows, or binned on both hosts?
  — In TS.
  Both hosts return one memory-state row per card in review, with the weights of the presets those cards use.
  `@koloda/srs` computes retrievability with ts-fsrs, the library that schedules, and bins all four distributions.
  The archived `statistics` task kept raw review rows on the host.
  This read sends card rows across IPC for the first time; review rows still stay on the host.
- [x] 4. Does the assistant read the new figures too (`docs/specs/ASSISTANT-DATA-ACCESS.md` §Resources)?
  — Summary figures only: the overdue count and the cards added over the period.
  Not the distributions and not the hourly breakdown.
- [x] 5. Which states split the answer buttons?
  — New, learning, relearning, and review, as the activity bars split.
  Anki shows learning, young, and mature instead.
- [x] 6. How long can the forecast run?
  — The forecast gets its own span toggle (month, 3 months, year), and the host reads 365 learning days.
  For a year it sums weeks, as the activity bars do.

## Plan

Each item changes both hosts' read, its domain twins, the page, the spec, and the tests together.
Each leaves the repo green.
The shared repo cases in `crates/koloda/tests/repo-cases/statistics.json` run on both hosts.
Every item that changes the read extends them.
Generated host types are refreshed with `bun run gen:host-types` whenever `Statistics` changes shape.

- [x] 1. Add card distributions to Statistics
  Goal: The Statistics page gains a Distributions section with four histograms over the cards in review state:
  interval (`cards.scheduled_days`, in days), stability (days), difficulty (1 to 10), and retrievability now (percent).
  Both reads (`crates/koloda/src/repo/statistics.rs`, `libs/db-sqlite/src/lib/statistics.ts`) return
  `memory`: one row per card in review state, deck filter applied, with `scheduledDays`, `stability`, `stabilityFast`,
  `difficulty`, `lastReviewedAt`, and the card's deck `algorithmId`; and `algorithms`: the id and weights of each
  preset those cards use.
  Add the types to `domain/statistics.rs` and `libs/srs/src/lib/statistics.ts` as twins.
  In `@koloda/srs`, a new module computes each card's retrievability with the FSRS-7 model's forgetting curve
  (`ts-fsrs/models/fsrs-7`, weights clipped with `clipFSRS7Parameters` as `createFSRSScheduler` does) at the
  elapsed time since `lastReviewedAt`, using the card's own preset (question 2), and bins all four figures.
  Read the installed ts-fsrs types for the curve's memory-state input before relying on it.
  It stays out of `statistics-views.ts`, which must import nothing at runtime.
  The section ignores the period; with no card in review it says so instead of showing charts.
  Add `docs/specs/STATISTICS.md` §Distributions and list the section in §Scope.
  Constraints: no schema change. Reuse `@koloda/ui` charts; add a chart only if none can draw a histogram.
  Done when: `cargo test -p koloda`, the `libs/srs`, `libs/db-sqlite`, and `libs/srs-react` vitest suites, and
  `bun run check:host-types` pass; the shared repo cases cover a deck filter and two presets; a unit test pins
  retrievability for a known memory state and elapsed time.
  Commit: Add card distributions to Statistics
  Depends on: none

- [x] 2. Lengthen the Statistics forecast and show overdue cards
  Goal: `FORECAST_DAYS` becomes 365 on both hosts (Rust `domain/statistics.rs`, TS `libs/srs/src/lib/statistics.ts`).
  Both reads also return `overdue`: the cards not new whose `due_at` falls before today's learning day starts.
  The forecast section gets its own span toggle, month (30), 3 months (90), year (365), month by default, not saved;
  a year sums weeks starting on Monday, as the activity bars do (question 6).
  Today's bar still counts overdue cards; the section also shows the overdue count.
  The assistant summary keeps its 30-day due figures.
  Update `docs/specs/STATISTICS.md` §Forecast.
  Constraints: the forecast still ignores the period filter.
  Done when: `cargo test -p koloda` (including the domain twin tests in `tests/domain/statistics_tests.rs`), the
  `libs/srs` DST twin `statistics.dst.test.ts`, `libs/db-sqlite`, and `libs/srs-react` suites, and
  `bun run check:host-types` pass; a test covers a card due on day 200 and an overdue card.
  Commit: Lengthen the Statistics forecast and show overdue cards
  Depends on: none

- [x] 3. Split Statistics grade counts by card state
  Goal: The retention section shows the grade counts per state before the grade (new, learning, relearning,
  review; question 5), each row with its shares, next to the overall counts.
  `StatisticsDay` gains the per-state grade counts on both domain twins; `rollUpDays` and a views helper sum them.
  Update `docs/specs/STATISTICS.md` §Retention.
  Done when: `cargo test -p koloda`, the `libs/srs`, `libs/db-sqlite`, and `libs/srs-react` suites, and
  `bun run check:host-types` pass.
  Commit: Split Statistics grade counts by card state
  Depends on: none

- [x] 4. Add the hourly breakdown to Statistics
  Goal: A new section shows, for each local hour of the day, the reviews in the period and the true retention of
  those in review state.
  Both domain twins group reviews into `hours`: rows of learning day, local hour 0 to 23, review count,
  review-state count, and review-state Again count, only for hours with reviews.
  Hours come from the local time of `created_at`; the DST twin tests cover a day with a repeated and a skipped hour.
  The views sum the rows of the period by hour. With no reviews in the period the section says so.
  Add `docs/specs/STATISTICS.md` §Hours and list it in §Scope.
  Done when: `cargo test -p koloda`, the `libs/srs` DST twin and views tests, `libs/db-sqlite`, and `libs/srs-react`
  suites, and `bun run check:host-types` pass.
  Commit: Add the hourly breakdown to Statistics
  Depends on: none

- [x] 5. Add cards added per day to Statistics
  Goal: A new section shows the cards added per learning day over the period, from `cards.created_at`,
  summed into weeks or months as the activity bars are, with the total for the period.
  Both reads return `added`: learning days with at least one card created, deck filter applied, grouped by the
  domain twins as reviews are. Deleted cards are not counted; a reset keeps a card's `created_at`.
  Add `docs/specs/STATISTICS.md` §Cards added and list it in §Scope.
  Done when: `cargo test -p koloda`, the `libs/srs`, `libs/db-sqlite`, and `libs/srs-react` suites, and
  `bun run check:host-types` pass.
  Commit: Add cards added per day to Statistics
  Depends on: none

- [x] 6. Let the assistant read the new statistics
  Goal: `summarizeStatistics` in `libs/srs/src/lib/statistics-views.ts` adds the overdue count and the cards added
  over the period (question 4); `shapeStatisticsOutput` and the `get_statistics` description in `libs/ai` carry them.
  The desktop main process, the web runtime, and the phone's `apps/mobile/src/host/ai-runtime.ts` all read through it.
  Update `docs/specs/ASSISTANT-DATA-ACCESS.md` §Resources.
  Constraints: no distributions and no hourly figures in the summary. The phone needs a fresh native build before
  its assistant sees the new fields; add that to its handoff in `tasks/DEFERRED.md` at Archive.
  Done when: the `libs/srs` views tests and the `libs/ai` assistant-tools tests pass.
  Commit: Let the assistant read the new statistics
  Depends on: 2, 5

## Outcome

The Statistics page gained the figures Anki users judge their progress by, on desktop and in the web demo.
A Distributions section bins the cards in review now by interval, stability, difficulty, and retrievability,
each with its average; retrievability comes from ts-fsrs with each card's own deck preset.
The forecast looks a month, a quarter, or a year ahead and shows the overdue cards.
Retention gained a table of grades by the card's state before the grade.
An Hours section shows reviews and true retention by local hour of the day.
A Cards added section shows the cards added per learning day of the period.

Both hosts return the new rows: `get_statistics` in `crates/koloda` and `getStatistics` in `@koloda/db-sqlite`.
They send one row per card in review and its preset's weights, so the distributions are computed in `@koloda/srs`.
Shared cases in `crates/koloda/tests/repo-cases/statistics.json` pin both hosts, and DST twins pin the hourly and
cards-added grouping.
The assistant's `get_statistics` summary gained the overdue cards and the cards added in the period.
The young and mature retention split stays out; `statistics-maturity-retention` on the backlog holds it.

Not run: the desktop e2e spec, the new sections by hand in either host, and any native mobile build;
the web statistics e2e spec passed, and the mobile build is in `tasks/DEFERRED.md`.

Spec: docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/STATISTICS.md
Review: nit 1 (CODE-STYLE.md §Change Discipline, distribution bins and types exported though only the page's API is used)
Change rounds: 0

# Statistics page

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/RUST.md, agents/DEPENDENCIES.md, agents/LAYOUT.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/ADD-ASSISTANT-TOOL.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/APP-ROLES.md, docs/specs/LEARNING-SETTINGS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-TOOL-ACTIVITY.md, apps/electron/README.md, apps/electron/IPC.md, libs/native-ipc/README.md, apps/design-system/README.md, apps/web-e2e/README.md, libs/e2e/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/ADD-HOTKEY.md, docs/specs/HOTKEYS.md
Flow: local

## Intent

The user can see how their studying goes over time, on a Statistics page of its own in the main navigation.
It shows activity per day, retention, the coming workload, the collection by state, and time spent,
for all decks or one deck, over a chosen period.

Everything comes from data the app already stores: the `reviews` log and the cards' scheduling columns.
No schema change, no new synced kind, no new setting.

Done when, on desktop and in the web demo:

- the main navigation has Statistics, and `koloda:statistics` links to it;
- the page shows the five sections below with a deck filter and a period filter;
- `docs/specs/STATISTICS.md` describes it, and the help corpus includes it;
- the assistant can read the same figures through a read tool.

## Scope

In:

- **Filters.**
  Deck: all decks or one deck.
  Period: 1 month, 3 months, 1 year, all time.
- **Activity.**
  - Reviews per learning day as stacked bars, split by the state recorded on the review
    (new, learning, relearning, review).
    Bars roll up to weeks for 1 year and to months for all time.
  - A calendar heatmap of the last year, whatever the period.
  - Current and longest streak, over all time, whatever the period.
    A streak counts consecutive learning days with at least one review; today without reviews does not break it yet.
- **Retention.**
  - True retention: the share of reviews of cards in review state not graded Again, over the period.
  - Grade distribution over the period.
  - With one deck selected, the deck preset's desired retention is shown next to it.
    With all decks, no target is shown, since decks may use different presets.
- **Forecast.**
  Cards coming due per learning day for the next 30 days; overdue cards count toward today.
  New cards are left out.
- **Collection.**
  Cards by state (new, learning, relearning, review); review cards split into young and mature.
  Mature means a scheduled interval of 21 days or more.
- **Time.**
  Time studied per learning day and the average per review, from `reviews.time`.
- **Rules shared with today's totals.**
  - A review belongs to the learning day of its `created_at`, as LEARNING-SETTINGS.md (§Learning Day) counts today.
    So the Statistics bar for today equals the Dashboard's today totals.
  - Reviews marked ignored are left out.
  - Resetting or deleting a card deletes its reviews, so its history leaves the statistics.
    The spec states this; reset is not changed.
  - Reviews synced from other devices count like local ones.
- **Hosts.**
  One host read returns per-learning-day aggregates and card counts.
  It is mirrored in `crates/koloda` (desktop) and `libs/db-sqlite` (web).
  Raw review rows never cross IPC; each host groups them into learning days itself.
  Period filtering, rollups, retention, and streaks are pure TS in `libs/srs`, over the host result.
- **Charts.**
  `@tanstack/charts` 1.5.0, React entry `@tanstack/charts/react`, SVG output, themed through the token layer.
- **Assistant.**
  A read tool returning the same figures, so the assistant can answer "how am I doing?".
  ASSISTANT-DATA-ACCESS.md stops saying past days' reviews are not read.

Out:

- The mobile app.
  STATISTICS.md (§Mobile App) states it has no statistics yet.
  `MobileQueries` picks from `Queries`, so the new query needs no mobile stub.
- Per-card charts: card details already show review history.
- Stability and difficulty distributions, hour-of-day breakdowns, FSRS-predicted retention.
- Keeping review history across reset (marking reviews ignored instead of deleting them).
  That changes CARDS.md and the optimizer's input, and needs its own decision.
- Export of statistics.

Deferred entries in the area (`tasks/DEFERRED.md`):

- `libs/db-sqlite`: web keeps a second implementation of every repo (finding F3 of
  `tasks/archive/host-persistence-architecture.md`).
  This task adds one more twin; the shared case file is the guard against drift.

Backlog entries in the area: none.

## Open questions

- [x] Own page or a Dashboard section — own page in the main navigation.
- [x] Mobile in this task — no; the spec names the difference.
- [x] Keep history across reset — no; statistics show the data as it stands.
- [x] Chart library — `@tanstack/charts`.
  Maintenance signals, read from the npm registry on 2026-12-02:
  1.5.0 released 2026-11-07, first published 2026-07-29, MIT,
  maintainers tannerlinsley, alemtuzlak, kevinvandy, about 1.36M downloads in the last week.
  Peers React 18 or 19 (repo is on 19.3.0); no install scripts.
  Pulls about 13 `d3-*` modules as regular dependencies.
  Its docs follow unreleased `main`, so item 1 checks the installed types before relying on an option.
- [x] Does Statistics get a navigation hotkey like the other main pages (`agents/ADD-HOTKEY.md`)? — yes.
- [x] Where in the navigation? — right after Dashboard.

## Plan

- [x] 1. Add `@tanstack/charts` and a themed chart catalog page
  Goal: Prove the library fits before any data work.
  Add `@tanstack/charts@1.5.0` with `bun add`, pinned like its neighbors, to the package that will own the chart
  wrappers (`libs/ui` unless its README's "Does NOT own" rules it out; then `libs/srs-react`).
  Write thin wrappers for the three shapes the page needs: stacked bars over time, a calendar heatmap (`cell` mark),
  and plain bars.
  Colors come from the token layer (`agents/CSS.md`) through the library's `--ts-chart-*` variables and
  `currentColor`, so every color theme and both schemes work without per-chart color props.
  Read the installed types in `node_modules/@tanstack/charts` for every option used; do not rely on the website.
  Add a design-system catalog page showing each wrapper with sample data.
  Constraints: no app route, no data access.
  Check `bun run check:workspace-deps` for the layer the dependency lands in.
  Done when: `bun run check:push` passes; the catalog page renders all three charts in light and dark schemes and
  in each color theme (human check in `apps/design-system`).
  Commit: Add @tanstack/charts with themed chart wrappers
  Depends on: none

- [x] 2. Read statistics aggregates in the koloda crate
  Goal: Add the desktop host read.
  In `crates/koloda`, add `get_statistics(db, GetStatisticsData { deck_id })` in `repo/statistics.rs`
  and its types and grouping in `domain/statistics.rs`.
  It returns:
  - `days`: one entry per learning day that has reviews, all time, oldest first, with the day's date,
    counts by the state recorded on the review, counts by rating, review-state lapses (`reviewAgain`),
    and summed `time`.
    Reviews marked ignored are left out; a deck filter joins through `cards.deck_id`.
    Learning days use the learning settings' `dayStartsAt` and `domain/learning_day.rs`,
    applied to each review's `created_at` in local time, so daylight-saving changes do not shift days.
    Grouping happens in Rust; SQL selects only `created_at`, `state`, `rating`, `time`.
  - `cards`: counts by card state, review cards split young and mature (`scheduled_days` < 21 or ≥ 21).
  - `forecast`: non-new cards by learning day of `due_at` over 30 days, overdue counted into today;
    days without cards are left out.
  - `desiredRetention`: the selected deck's preset retention, or none with all decks.
  Domain tests (`tests/domain/statistics_tests.rs`, America/New_York) cover the boundary with minutes,
  a learning day across midnight and across daylight saving, the counts, and the forecast's first and last day.
  Integration tests cover today matching `get_todays_review_totals` and the missing-settings error.
  Constraints: read-only; no migration; no sync change.
  Done when: `cargo test -p koloda` passes; `bun run check:rust-push` passes.
  Commit: Read statistics aggregates in the koloda crate
  Depends on: none

- [x] 3. Mirror statistics aggregates in db-sqlite
  Goal: Add the web host read with the same result as item 2, and pin both hosts with shared cases.
  Add the result's Zod schema and TS type to `libs/srs` (mirroring the Rust domain types per
  `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`), and the learning-day grouping and forecast beside
  `getLearningDayRangeAt`, with daylight-saving tests in the America/New_York Vitest config.
  Add `getStatistics(db, { deckId })` to `libs/db-sqlite`, exported from its index, with a twin of the
  "today matches today's totals" integration test.
  Add `crates/koloda/tests/repo-cases/statistics.json` (`getStatistics`) and its adapter on both hosts.
  The seeder gains two kinds on both hosts, `settings` (through the settings write) and `review` (through the lesson
  result submit), with defaults in `defaults.json` and the README updated.
  Cases leave out learning-day dates, which depend on the machine's time zone, and stay clear of day boundaries:
  ignored reviews, deck filter, state and rating counts, lapses, time, two days apart, young/mature at 21,
  new cards left out of the forecast, overdue in today's forecast, desired retention for one deck and for all,
  empty database, missing learning settings.
  Constraints: same output shape and field names as the Rust serde output; no UI.
  Done when: the shared cases pass on both hosts (`cargo test -p koloda`, `bun run test:libs`);
  `bun run check:push` passes.
  Commit: Mirror statistics aggregates in db-sqlite
  Depends on: 2

- [x] 4. Expose statistics to the desktop and web hosts
  Goal: Make the read reachable from React on both hosts.
  Add a NAPI method in `apps/electron/src-rust`, the `cmd_get_statistics` channel in `libs/native-ipc`
  and `apps/electron/src/data-ipc.ts`, and update `apps/electron/IPC.md`.
  Add `getStatisticsQuery(deckId?)` to the `Queries` interface in `libs/core-react`, and implement it in
  `apps/electron-react`, `apps/web`, and `apps/design-system` (sample data).
  Register its prefix in the cache-refresh table for the kinds it reads: reviews, cards, decks, algorithms,
  and learning settings (`docs/decisions/CACHE-REFRESH.md`).
  Constraints: no UI yet.
  Done when: `bun run check:push` passes, including the IPC contract tests and the electron unit tests.
  Commit: Expose statistics through IPC and app queries
  Depends on: 3

- [x] 5. Derive statistics views in libs/srs
  Goal: Turn the host result into what each section draws, as pure functions with unit tests.
  - Filter days to a period (1 month, 3 months, 1 year, all time), counted in learning days back from today.
  - Roll days up to weeks (1 year) or months (all time).
  - True retention, grade distribution, time per day, and average time per review over the period.
  - Current and longest streak over all days; a today without reviews does not break the current streak yet.
  - The last year of days for the heatmap, with empty days filled.
  Both hosts also return `today`, the learning day `now` falls in, named as the days are, so the views count
  periods and streaks from the same day the host groups by.
  Constraints: no I/O; no React; one implementation (the UI and the assistant tool both use it).
  Done when: `bun run test:libs` passes with tests for each function, including empty history, a single day,
  a gap, and a period longer than the history.
  Commit: Derive statistics views from per-day aggregates
  Depends on: 3

- [x] 6. Add the Statistics page with filters and activity
  Goal: Ship the page shell and its first section.
  Add the `/statistics` route in `libs/app-react`, the main navigation entry and icon right after Dashboard,
  and `koloda:statistics` in the assistant app links.
  Add a navigation hotkey for it like the other main pages (`agents/ADD-HOTKEY.md`, `docs/specs/HOTKEYS.md`).
  The page has the deck filter and period filter, and the Activity section: stacked bars, heatmap, streaks.
  It shows an empty state when there are no reviews.
  Write `docs/specs/STATISTICS.md` (Scope, What it is, Core model, Filters, Activity, the shared rules from this
  task's Scope, and §Mobile App saying the phone has no statistics yet).
  Add Statistics to `docs/help/APP-MAP.md`; run `bun run gen:help`.
  Translate all copy in en and ru (`agents/I18N.md`).
  Add a web e2e spec in `apps/web-e2e` that grades one card and sees it on the page.
  Constraints: follow `agents/LAYOUT.md` for narrow and wide layouts; no other sections yet.
  Done when: `bun run check:push` and `bun run check:docs` pass; unit tests cover the page's states;
  the web e2e spec is written (run on approval, `agents/VERIFY.md`).
  Commit: Add the Statistics page with activity
  Depends on: 1, 4, 5

- [x] 7. Add retention, forecast, collection, and time sections
  Goal: Complete the page.
  Add the four remaining sections from Scope, using item 1's wrappers and item 5's functions.
  Retention shows the deck preset's desired retention only with one deck selected.
  Extend `docs/specs/STATISTICS.md` with a section each; run `bun run gen:help`.
  Translate all copy in en and ru.
  Constraints: no host change.
  Done when: `bun run check:push` and `bun run check:docs` pass; unit tests cover each section's empty and
  filled states.
  Commit: Add retention, forecast, collection, and time statistics
  Depends on: 6

- [x] 8. Let the assistant read statistics
  Goal: The assistant answers questions about past studying from the user's own figures.
  Add a read tool (`agents/ADD-ASSISTANT-TOOL.md`, ordinary read tool) named `get_statistics`,
  taking an optional deck id and a period, returning the item 5 figures in a compact shape.
  Add its activity row label in en and ru.
  Update `docs/specs/ASSISTANT-DATA-ACCESS.md`: past days' reviews are now read, through this tool only.
  Run `bun run gen:help`.
  Tools are the same on every host, so the mobile assistant gets it too:
  expose item 2's `get_statistics` through the mobile façade (`apps/mobile/src-rust`) and
  `apps/mobile/src/host/ai-runtime.ts`.
  Only the tool reaches mobile; the page stays desktop and web.
  The executor stays I/O-free and cannot import `@koloda/srs`, so each host binder sums the statistics with
  `summarizeStatistics` (`@koloda/srs`), and the executor only rounds and shapes them.
  The desktop main process imports it from `@koloda/srs/statistics-views`, a subpath with no runtime imports,
  since the package root's Lingui macros do not run there.
  Constraints: no mobile UI.
  Done when: `bun run check:push` and `bun run check:docs` pass; executor tests cover the tool with and without
  a deck id; the mobile build check in `apps/mobile/README.md` is listed for the human.
  Commit: Let the assistant read statistics
  Depends on: 4, 5

## Outcome

A Statistics page, right after the Dashboard in the main navigation, on desktop and in the web demo.
It has a deck filter and a period filter, and five sections: activity (stacked bars, a year calendar, streaks),
retention (true retention, the deck preset's desired retention, grades), a 30-day forecast,
the collection by state with young and mature cards, and time spent.
A navigation hotkey (`S` by default) and the `koloda:statistics` link open it.

Both hosts read one aggregate, `get_statistics` in `crates/koloda` and `getStatistics` in `@koloda/db-sqlite`,
grouped into learning days by `created_at`, so today's figures match the Dashboard's.
Both return `today`, the learning day now falls in.
Shared cases in `crates/koloda/tests/repo-cases/statistics.json` pin both hosts; the seeder gained `settings` and
`review` kinds.
The views (periods, rollups, retention, streaks, the assistant's summary) are pure TS in `@koloda/srs`;
`@koloda/srs/statistics-views` exposes them with no runtime imports for the desktop main process.

Charts use `@tanstack/charts` 1.5.0 through three themed wrappers in `@koloda/ui`, with chart tokens in both
schemes and a `chart` utility for axis text and the tooltip.
The design-system app shows the wrappers at `/charts` and the real page at `/statistics`.

The assistant's `get_statistics` read tool returns the period's summed figures on desktop, web, and mobile.
On mobile only the tool ships, through a new façade call; the phone has no Statistics page.

Not run: the web and desktop e2e specs (they typecheck), the design-system look in each theme, and any native mobile
build; the mobile build is in `tasks/DEFERRED.md`.

Spec: docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-SETTINGS.md, docs/specs/ASSISTANT-TOOL-ACTIVITY.md, docs/specs/HOTKEYS.md, docs/specs/STATISTICS.md
Review: blocking 2 (apps/web-e2e/README.md §Where it sits, the two spec sets mirror each other; tasks/archive/statistics.md item 4 Done when, a test `Queries` stub missed the new query and failed CI), nit 2
Change rounds: 0

# Statistics and onboarding fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/STATISTICS.md, docs/specs/ONBOARDING.md, docs/specs/LEARNING-SETTINGS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, agents/I18N.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about statistics and onboarding from the audit round of 15-21 Dec 2026.

- STAT-1 to STAT-5 and ONB-1 to ONB-5 come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 11.
  All were audited at `5137e7bb`.
- Triage read the cited code again at `9ee1ca72`, where this task branches. All ten hold.
- FOUND-1 was found during triage, beside STAT-2.
- No app and no test ran.
  A scratch copy of the TypeScript window calculation, run in America/New_York, gave the windows quoted in STAT-2 and
  FOUND-1.
- Line numbers below are at `9ee1ca72`.
- FOUND-2 came last: a check of items 3, 6, and 7 in the running web app, after the review, showed it.
  The human added it as item 9 (2026-12-27).

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- the statistics labels say reviews where they count reviews;
- an intro that fails to load is skipped, not completed, and the grade hints wait for a lesson that reaches its cards;
- a device that joins a space at first setup has no onboarding state, whatever an earlier database left behind;
- the completion hint promises only the first card's return;
- learning days never overlap, on either host, when Day starts at falls into a skipped hour;
- the rows of the statistics calendar run from Monday to Sunday.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- onboarding or a statistics page on the phone, and a replay of the intro;
- the statistics items in `tasks/BACKLOG.md`;
- a component test setup for `apps/electron-react`, whose tests run without a DOM.

### Should-fix

- STAT-1. Spec violation, Should-fix: two figures say "card" where they count reviews.
  Decision: fixed by item 3, with the wording of question 2.
  - `libs/srs-react/locales/en/messages.po:1140` says "Average per card", and Russian says "В среднем на карточку".
    The value is the total time divided by the number of reviews.
    STATISTICS.md (§Time): "The average per review, in seconds".
  - `:1116` says "Review cards graded", and Russian says "Оценено карточек на повторении".
    The value counts reviews. STATISTICS.md (§Retention): "How many reviews of cards in review state there were."
  - A card reviewed three times in the period adds three to each count.
- FOUND-2. Spec violation, Should-fix: the calendar's rows start at today's weekday, not on Monday.
  Decision: fixed by item 9.
  - `libs/ui/src/lib/primitives/charts/calendar-heatmap.tsx:49` lists the weekdays from Monday on a scale that a
    function returns. The chart library gives such a scale the order of the data instead, and keeps only the domain of
    a scale passed as it is.
  - The oldest of the 365 days falls on today's weekday, so the rows are right only on a Monday.
    On a Saturday they run Saturday, Sunday, Monday to Friday, while each column still holds a week from Monday on.
  - STATISTICS.md (§Activity) calls it a calendar and names no row order; the Monday start is the component's own.
- ONB-1. Spec violation, Should-fix: a load failure in the second pass marks the intro completed.
  Decision: fixed by item 5.
  - `libs/srs-react/src/lib/lessons/use-lesson-intro-onboarding.ts:14` takes any finished second pass as the finish
    screen. A failed load also ends in the finished phase, with its error kept (`lesson-reducer.ts:272-276`).
  - ONBOARDING.md (§Finish Screen): "A load failure in the intro ends it with an error instead of the finish screen;
    closing it then skips the intro."
  - The device then also loses its grade hints, since those are not for a completed intro.
  - The intro's cards are in memory, so a failure is unlikely.
- ONB-3. Improvement, Should-fix: the spec's failure and resume paths have no test.
  Decision: fixed by items 5 and 6.
  - No test covers a load failure in either pass, a stored `gradeHint: "showing"` at start, which stands for a quit
    during a lesson, or a close on the screen between the passes.

### Later

- STAT-2. Spec violation, Later: a Day starts at inside a skipped hour moves an hour of the next day onto the previous
  learning day.
  Decision: fixed by item 1, in the window itself.
  - The window carries the shifted time to the next date (`crates/koloda/src/domain/learning_day.rs:25-37`,
    `libs/srs/src/lib/reviews.ts:70-92`).
    With "02:30" in New York, the window seen from 2024-03-10 12:00 is 03-10 03:30 to 03-11 03:30.
    The window seen from 03-11 02:45 starts at 03-11 02:30, so the two share an hour.
  - The statistics reuse a window while reviews fall into it, and the forecast chains windows by their ends
    (`crates/koloda/src/domain/statistics.rs:214`, `:375-380`; `libs/srs/src/lib/statistics.ts:166`, `:231-235`).
    So a review at 03-11 02:45 counts toward 03-10 when 03-10 has a review, and toward 03-11 when it has none.
  - The `WHY` comments there say that the window "is exact across DST".
  - The report proposed to cut the reused windows in the statistics.
    Fixing the window makes those comments true, needs no change in the statistics, and fixes FOUND-1 too.
  - Two pairs of tests hold the current windows: `learning_day_tests.rs:235` and `reviews.dst.test.ts:83` expect the
    03:30 end, and change. The ones for the day before, `:248` and `:95`, stay.
  - It takes a Day starts at within the skipped hour, and affects one hour a year. The default is 05:00.
- FOUND-1. Spec violation, Later: early on the day of the change, today's totals miss an hour of reviews.
  Decision: fixed by item 1.
  - With the same settings, the window seen from 2024-03-10 01:00 starts at 03-09 03:30, though that learning day
    started at 03-09 02:30.
    Today's totals and the daily limits then leave out reviews made between the two
    (`crates/koloda/src/repo/reviews.rs:223`, `libs/db-sqlite/src/lib/reviews.ts:75`).
- STAT-3. Risk, Later: the retention figures have no upper date bound, unlike the other sections and the assistant.
  Decision: fixed by item 2.
  - `libs/srs-react/src/lib/statistics/statistics-retention.tsx:27` keeps every day from the period's start on.
    Activity, time, and hours stop at today, and so does the assistant's summary
    (`libs/srs/src/lib/statistics-views.ts:285`).
  - A review synced from a device whose clock runs ahead can fall on tomorrow's learning day.
    It then counts in retention and grades only.
- STAT-4. Improvement, Later: the spec restates the cap on review time, and previews a section in its Core model.
  Decision: fixed by item 4.
  - `docs/specs/STATISTICS.md:170` repeats the one-hour cap whose home is LESSON-SESSION.md (§Grading).
  - `:26`, **Activity**, lists what the section shows and defines no term.
- STAT-5. Improvement, Later: the desired-retention docs name only one of the cases without a value.
  Decision: fixed by item 4.
  - `crates/koloda/src/domain/statistics.rs:169`, its copy in `libs/native-host/src/generated/Statistics.ts:32`, and
    `libs/srs/src/lib/statistics.ts:107` say none, or null, "for all decks".
    Since `1370da81` a subtree whose decks use different presets has none either, as the spec says.
- ONB-2. Spec violation, Later: a resumed grade hint is used up by a lesson that never reaches its cards.
  Decision: fixed by item 6, per question 1.
  - `libs/srs-react/src/lib/lessons/use-lesson-close.ts:27` turns "showing" into "shown" on every close of a real
    lesson. After a quit during the first lesson, opening the next one and closing it before its cards ends the hints.
- ONB-4. Risk, Later: joining a space at first setup leaves an existing onboarding state in place.
  Decision: fixed by item 8.
  - `apps/electron-react/src/components/setup.tsx:63-69` writes nothing to the state, and only Start fresh does.
    The database and the browser storage are separate files, so a user who deletes the database keeps the old state.
  - A leftover "offered" then opens the intro on a joined device, and a leftover "skipped" gives it grade hints.
    ONBOARDING.md (§Relationships) says that such a device has no onboarding state.
  - The report proposed to clear it when the first download ends. That misses a user who quits during the download:
    the join has already seeded the settings, so the next start opens the app without this screen.
- ONB-5. Improvement, Later: the completion hint gives the soonest card's time as the time for every card.
  Decision: fixed by item 7, with the wording of question 2.
  - `libs/srs-react/src/lib/lessons/lesson-completion.tsx:35-41` formats the earliest due date into "These cards come
    back in {distance}."
    After one "Again" and several "Easy", it says that every card returns within minutes.
  - The distance has no sign, so a due date already past reads as one ahead.

### Resolved deferred entries

None.

## Open questions

- [x] 1. ONB-2: is "the next one" the next lesson that reaches its cards, or the next one opened? — The next lesson that
  reaches its cards (human, 2026-12-27).
  The sentence before it in ONBOARDING.md (§Grade Hints) already ties the hints to such a lesson.
- [x] 2. STAT-1 and ONB-5: is this wording right, above all in Russian? — Yes (human, 2026-12-27):
  - Average time: "Average per review", «В среднем на повторение».
  - Retention count: "Reviews of cards in review", «Оценки карточек на повторении».
  - Completion hint: "The first of these cards comes back in {distance}.",
    «Первая из этих карточек вернётся через {distance}.»

## Plan

- [x] 1. Keep learning days from overlapping when the clock skips their start (STAT-2, FOUND-1)
  Goal: both ends of a learning-day window come from the configured time on their own date, on both hosts.
  - `learning_day_range_at` and `getLearningDayRangeAt` resolve the previous and next boundary from Day starts at, not
    from today's shifted boundary. Their comments follow.
  - LEARNING-SETTINGS.md (§Learning Day) says that a start the clock skips moves forward on that date only.
  - `bun run gen:help` runs after the spec change.
  Constraints: the statistics code does not change. Windows outside a skipped hour stay as they are.
  Done when: twin tests with "02:30" in New York show that the windows seen from 2024-03-10 01:00, 03-10 12:00, and
  03-11 02:45 meet without overlap. Twin statistics tests put a review and a due card at 03-11 02:45 on 03-11, also
  after a review on 03-10. `bun run check:changed` and `bun run check:docs` pass.
  Commit: Keep learning days apart when the clock skips their start
  Depends on: none

- [x] 2. End the retention period at today (STAT-3)
  Goal: one function in `@koloda/srs`, next to `getPeriodStart`, gives a period's days up to today.
  The retention section and `summarizeStatistics` both use it.
  Constraints: the other sections and the assistant's figures do not change.
  Done when: a view test leaves out a day before the start and one after today; `bun run check:changed` passes.
  Commit: End the retention period at today
  Depends on: none

- [x] 3. Label the review counts as reviews (STAT-1, per question 2)
  Goal: the two labels say reviews, in English and Russian.
  Constraints: message ids stay. The catalogs are extracted and compiled for every app, as `agents/I18N.md` says.
  Done when: `bun run check:changed` and `bun run check:i18n` pass.
  Commit: Label the statistics' review counts as reviews
  Depends on: none

- [x] 4. Correct the statistics spec and type docs (STAT-4, STAT-5)
  Goal: the time section points at LESSON-SESSION.md (§Grading) for the cap, and the Core model drops **Activity**.
  The three desired-retention docs also name decks with different presets.
  - `bun run gen:host-types` and `bun run gen:help` run after the change.
  Constraints: docs, comments, and generated files only.
  Done when: `bun run check:docs`, `bun run check:host-types`, and `bun run check:changed` pass.
  Commit: Correct the statistics spec and type docs
  Depends on: none

- [x] 5. Skip an intro that failed to load (ONB-1, ONB-3)
  Goal: only a second pass without a load error completes the intro.
  Constraints: a close after the finish screen keeps "completed".
  Done when: tests in `use-lesson-intro-onboarding.test.tsx` show that the intro ends as skipped after a load failure in
  the first pass, after one in the second pass, and after a close between the passes.
  The second-pass case fails without the fix. `bun run check:changed` passes.
  Commit: Skip an intro that failed to load
  Depends on: none

- [x] 6. Keep the grade hints for a lesson that reaches its cards (ONB-2, ONB-3, per question 1)
  Goal: a close ends the hints only when the lesson had a session.
  - ONBOARDING.md (§Grade Hints) says "the next one that reaches its cards", and `bun run gen:help` runs.
  - The invariant on `gradeHint` in `libs/core-react/src/lib/onboarding.ts` follows.
  Constraints: a lesson that reached its cards still ends the hints, also when it is closed early.
  Done when: tests in `use-lesson-grade-hint.test.tsx` start from a stored "showing". It survives a close on the setup
  screen, the next studied lesson shows the hints, and closing that one ends them.
  `bun run check:changed` and `bun run check:docs` pass.
  Commit: Keep the grade hints for a lesson that reaches its cards
  Depends on: none

- [x] 7. Say when the first card comes back, not all of them (ONB-5, per question 2)
  Goal: the completion hint speaks of the first card, in English and Russian, and is left out once that card is due.
  - ONBOARDING.md (§Grade Hints) says both, and `bun run gen:help` runs.
  Constraints: the message id stays. The catalogs are extracted and compiled for every app.
  Done when: a test of `LessonCompletion` shows the hint for a due date ahead and none for one past;
  `bun run check:changed`, `bun run check:i18n`, and `bun run check:docs` pass.
  Commit: Say when a first lesson's first card comes back
  Depends on: none

- [x] 8. Clear the onboarding state when a device joins at first setup (ONB-4)
  Goal: the setup screen removes the state as soon as the join succeeds, before the first download.
  Constraints: Start fresh still offers the intro. Joining later, from the sync settings, keeps the state.
  Done when: `bun run check:changed` passes. The write has no automated test: the app's tests run without a DOM, and
  `sync-first-run-join.test.tsx` already holds the moment that `onJoined` runs.
  Manual verify, on desktop: with `koloda-onboarding` set to a skipped intro and no database, join a space, quit during
  the download, and start again. The key is gone, and no intro or grade hint shows.
  Commit: Clear the onboarding state when a device joins a space
  Depends on: none

- [x] 9. Keep Monday on the calendar's top row (FOUND-2)
  Goal: the calendar's rows run from Monday to Sunday, whatever weekday its oldest day falls on.
  Constraints: the columns and the other charts stay as they are.
  Done when: a test draws the calendar from a Saturday on and finds each day in its column and row.
  It fails without the fix. `bun run check:changed` passes.
  Commit: Keep Monday on the top row of the statistics calendar
  Depends on: none

These items fix bugs already on `main`, so their commits carry an `Escapes:` line:
item 1 `6d055518`, items 2 and 3 `50cf31ac`, items 5 and 8 `07321803`, items 6 and 7 `9bb733c5`, item 9 `f95bda3f`.

## Outcome

All ten audit findings are fixed, and so are the two found along the way.

- Both ends of a learning day come from Day starts at on their own date, on both hosts.
  Days no longer overlap when the clock skips that time.
- The retention section counts days up to today, as the other sections do.
  Two labels say reviews where they count reviews, and the calendar's rows run from Monday to Sunday.
- STATISTICS.md points at LESSON-SESSION.md for the cap on review time.
  The type docs name both cases without a desired retention.
- An intro that fails to load is skipped, not completed.
- The grade hints wait for a lesson that shows a card.
  A quit, a close on the setup screen, and a load that matches no cards all leave them for the next one.
- The completion hint speaks of the first card's return, and is left out once that card is due.
  Its `{distance}` carries the preposition, so Russian inflects the unit: «через 1 минуту».
  The sentences still read as approved in question 2.
- Joining a space at first setup clears the onboarding state that an earlier database left behind.

Checks: the steps of `bun run check:changed` passed on `79b589ba`; after it, only files under `tasks/` changed.
A headless browser script against the web dev server confirmed items 3, 6, 7, and 9 in the running app.
In a script over ten time zones and two years, the new learning-day windows always met; the old ones overlapped in nine.

Four things are left for later, in `tasks/DEFERRED.md`:

- item 8's check on desktop, which no test covers;
- the same Russian error in the line that says when the next card comes due;
- a review synced onto tomorrow's learning day, which still counts in the longest streak;
- a Day starts at between 23:01 and 23:59 in Greenland, where the hour that the clock skips ends at midnight.

Spec: docs/specs/LEARNING-SETTINGS.md, docs/specs/LESSON-SESSION.md, docs/specs/ONBOARDING.md, docs/specs/STATISTICS.md
Review: blocking 1 (ONBOARDING §Grade Hints), nit 2 (FUNCTIONAL-SPECIFICATIONS §One home per rule, item 7 Goal); all fixed
Change rounds: 2

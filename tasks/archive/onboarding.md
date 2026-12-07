# Onboarding

Status: done
Guides: docs/specs/ONBOARDING.md, docs/specs/LESSONS.md, agents/INDEX.md, docs/specs/INTERFACE-SETTINGS.md, docs/decisions/STORAGE-BUCKETS.md, agents/DECISIONS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/HOST-COMMANDS.md, crates/koloda-host/README.md, agents/RUST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md
Flow: local

## Intent

Offer a newcomer a short intro lesson that shows how spaced repetition works.
A person who has never used the method meets a new app and a new method at once.
Nothing explains how studying works.
First setup asks for language and color scheme, then opens the Dashboard
(`docs/specs/INTERFACE-SETTINGS.md` §First Setup).
On the desktop the Dashboard is empty: one algorithm, one template, no decks.
On the web it has sample decks, but nothing says how studying them works.

Done when, on the web and the desktop, a device set up from scratch opens the intro dialog by itself.
It opens on its invitation, where the user can start the intro or skip it.
It keeps opening at each app start until the user skips or finishes it.
A device that joined a sync space, or that was set up before this change, never opens it.
The intro runs a lesson on built-in cards, shows cards returning after simulated time, and ends with a next step.
It leaves no deck, review, or count behind.
After it is finished or skipped, it does not open again.
A user who did not finish the intro gets hints on their first real lesson.
An empty Dashboard says when the next card is due.

Source: brief `tasks/backlog/onboarding.md`, read at `main` commit `e81eb68b`, from a design discussion on 2026-11-15.
The discussion predates the mobile app.

## Scope

In, decided in the brief:

- Availability depends on the user, not the library.
  Onboarding is offered whether or not decks exist.
  It works the same on the web and the desktop.
- The intro is an ephemeral lesson.
  It runs on built-in cards held in memory.
  It creates no deck, saves no reviews, and does not count toward today's totals or daily limits.
  Nothing of it syncs.

In, proposed in the brief and confirmed by the human (question 1), with the human's changes (question 9):

- Onboarding state is per device (question 2).
  First setup from scratch offers onboarding; joining a sync space does not.
- The intro dialog opens by itself, not from the Dashboard (question 9).
  It opens over the app after first setup from scratch, and again at each app start while it is still offered.
  This replaces the brief's rule that onboarding is never forced and the user chooses from the Dashboard.
  The user is still never forced through it: skipping takes one step and nothing starts.
- Invitation: the dialog's first screen, before any card.
  Draft copy: "New to spaced repetition? Learn how it works in 5 cards, about a minute."
  It has Start and Skip; Skip, Escape, and the close control all skip.
  Closing during the intro asks for confirmation, as a real lesson does, and a confirmed close also skips.
  Once skipped or finished, it does not open again.
  Quitting the app mid-intro is neither, so the dialog opens again at the next start.
- Intro lesson shape:
  1. First pass: the user grades 4–5 built-in cards.
     The grade buttons show real intervals, and a card graded "Again" returns within the lesson.
  2. "Later…": a simulated time skip to each card's due date (question 10).
     Every card returns, and the buttons now offer longer intervals.
  3. Finish: one sentence stating the method, then a pointer to the next step.
     A library with decks points at studying one on the Dashboard (the web's sample decks);
     a library with none points at creating a deck (the desktop).
- Intro content: cards about the method itself, for example "What happens when you grade Again?".
  It is authored per interface language.
- Hints on the first real lesson.
  The first lesson a user ever starts, in any deck, gets one line on the grade buttons:
  "The better you remembered, the later you'll see it again".
  Its finish screen says when the cards return.
  This covers a user who skipped the intro.
  A user who finished the intro does not get them (question 4).
- "Nothing due" state: the Dashboard says when the next card is due ("Next card in 14 h") instead of only zeros.

Out:

- A permanent entry for replaying the intro (question 3): not shipped yet.
- The phone (question 5): no invitation, intro, or hints in `apps/mobile`.
  The phone ignores any field this task adds to a shared read.
- Intro slides, forgetting-curve diagrams, and a coach-mark tour.
- Any mention of FSRS, algorithms, or templates; the seeded defaults cover a newcomer.

Rejected in the brief:

| Idea | Why |
| --- | --- |
| Forced lesson straight after setup | Users can be annoyed at being dragged into an activity; the human's dialog opens on a skippable invitation, not a lesson |
| "Have you used Anki before?" at setup | Unneeded once the invitation is optional; users self-select on the Dashboard |
| Offering onboarding only on an empty Dashboard | Having decks says nothing about knowing how to study; it would skip the web |
| A real, persisted intro deck | Leaves a deck to delete, syncs, and affects totals and limits; a simulated skip shows cards returning |

Related backlog entries in the area, untouched by this task:
`lesson-skip-empty-fields`, `lesson-answer-timer`, `typed-answer-diff`,
`lesson-review-ahead`, `lesson-review-forgotten`.

## Findings at triage

How tightly the lesson is bound to persistence, read at `e81eb68b` (the brief's first open question):

- The reducer is persistence-free.
  `libs/srs-react/src/lib/lessons/lesson-reducer.ts` takes cards, templates, and algorithms as data.
  It computes grades with `getCardGrades` from `@koloda/srs`, and queues each graded result in `draft.upload.queue`.
- Persistence enters only through `useLessonSessionCore` (`libs/srs-react/src/lib/lessons/use-lesson-session-core.ts`).
  It reads five `Queries` entries: `getSettingsQuery`, `getTodayReviewTotalsQuery`, `getLessonsQuery`,
  `getLessonDataQuery`, and `submitLessonResultMutation`.
  `useLessonUploader` (`lesson-uploader.tsx`) sends each queued result to `submitLessonResultMutation`.
- The web and desktop mount it through `useLessonSession` (`queriesAtom`).
  The phone mounts it through `useMobileLessonSession` (`apps/mobile/src/lesson/use-mobile-lesson-session.ts`).
- The lesson state is one global jotai atom (`lesson-store.ts`), so one lesson is open at a time.
  An intro run beside a real lesson needs its own store, or the intro must not open while a lesson is open.
- The clock is not injectable.
  `getCardGrades` (`libs/srs/src/lib/cards.ts:145`) reads `new Date()`.
  The reducer reads `Date.now()` and `new Date()` for review time and learn-ahead.
  A simulated "one day later" needs a clock passed in, or cards whose due dates are shifted back by a day.

So an ephemeral intro looks feasible without a second lesson engine.
It needs a session fed from memory instead of `Queries`, an uploader that discards results, and a way to fake time.

## Open questions

- [x] 1. Do the proposed invitation, lesson shape, content, first-lesson hints, and "nothing due" state all belong
  in this task, or do some split off? — all belong in this task.
- [x] 2. Where does the "finished or dismissed" state live: a synced user setting, or device-local
  (`docs/decisions/STORAGE-BUCKETS.md`)? — per device.
  A device set up from scratch is onboarded; a device that joined a space is not.
  So the state is written at first setup, and a device with no state (joined, or set up before this change) gets none.
- [x] 3. Where does the permanent entry for replaying the intro sit: settings, the nav, or elsewhere? — not shipped yet.
- [x] 4. Does the first-real-lesson hint still show for a user who completed the intro? — no.
- [x] 5. Does the phone get the same invitation and intro, and what is its first-run starter content? — no mobile
  onboarding in this task.
- [x] 6. How does the intro run: its own jotai store with in-memory queries, or a mode of the global lesson state?
  And how does it fake the day skip: an injected clock, or due dates shifted back? — a mode of the global lesson
  state, fed by an in-memory intro host; the day skip shifts the host's timestamps back (approved by the human).
  - The intro opens from the Dashboard, where no lesson can be open, so one global lesson state is enough.
    A separate jotai store would hide the shared atoms the lesson UI reads (language, queries, hotkeys).
  - `Lesson()` swaps its `Queries` for an in-memory intro host when the request is the intro.
    The reducer, the grade buttons, and learn-ahead run unchanged, so the intervals are real.
  - The host keeps the intro cards in memory and applies each submitted grade there, so nothing is saved.
  - The time skip moves each card's timestamps back until it is due, then requests the second pass (question 10).
    `getCardGrades` then previews from the card's due date with the real clock; `@koloda/srs` and Rust stay untouched.
- [x] 7. Is the intro specced as a new `docs/specs/ONBOARDING.md`, or as sections of `LESSONS.md` and
  `INTERFACE-SETTINGS.md`? — a new `docs/specs/ONBOARDING.md`.
- [x] 8. Who writes the intro cards' text in each interface language? — the last Plan item writes them,
  so the human can edit them before landing.
- [x] 9. How does the user meet the intro? — the human, after reading the draft Plan.
  It does not start from the Dashboard.
  A dialog opens by itself on its invitation, where the user can skip without starting.
  It opens whenever the user has not done it before, and only on a device set up from scratch.
  Skip, Escape, the close control, and a confirmed close mid-intro count as skipping; quitting the app does not.
- [x] 10. The default algorithm sends a new card graded Good to 5 days and Easy to 54 days, so after one simulated
  day only cards graded Again or Hard would return. How does the time skip work? — the human chose: skip to each
  card's due date. Every first-pass card returns, and the step reads "Later…", not "One day later…".

## Plan

- [x] 1. Run an intro lesson from built-in cards held in memory
  Goal: Let the lesson dialog run an intro that saves nothing.
  Add an intro request to `LessonAtomValue` (`libs/srs-react/src/lib/lessons/lesson-reducer.ts`).
  Add an intro host in `libs/srs-react/src/lib/lessons/`: an object with the five `LessonSessionQueries` entries,
  backed by in-memory cards, one template, and one algorithm (`DEFAULT_FSRS_ALGORITHM`).
  Its learning settings give a learn-ahead limit, so a card graded "Again" returns within the lesson.
  Its today's totals are zero; its submit mutation applies the graded card to its memory and saves nothing.
  `Lesson()` passes the intro host to `useLessonSessionCore` instead of `queriesAtom` when the request is the intro.
  The intro has no amounts: its configuring phase shows a stand-in for item 3's invitation instead of the init
  screen, and submitting it starts every intro card.
  Closing in that phase closes at once, as the init screen does (`docs/specs/LESSONS.md` §Phases).
  Ship 4 placeholder cards, with keys for every locale in `LOCALES`; item 6 writes the real text.
  Constraints: keep `useLessonSessionCore` mounted once (its INVARIANT).
  The intro host's query keys must not collide with the real ones, so a real lesson never reads intro data.
  Leave `@koloda/srs`, `crates/`, and `apps/mobile` untouched.
  No entry point yet; item 3 adds it.
  Done when tests in `libs/srs-react` show an intro going from its first screen into studying every intro card.
  They show "Again" bringing a card back, and no call reaching the real `submitLessonResultMutation`.
  They also show a real lesson opened after the intro reading real data.
  `bun run check:push` passes.
  Commit: Run an intro lesson from built-in cards held in memory
  Depends on: none

- [x] 2. Show the intro's cards again when each comes due
  Goal: When the intro's first pass finishes, show a "Later…" step instead of the completion screen.
  Continuing moves each card's timestamps in the intro host back until it is due, and starts a second pass
  (question 10).
  The second pass holds every first-pass card; the grade buttons show the longer intervals.
  When it finishes, the intro's finish screen shows one sentence stating the method and a pointer to the next step.
  A library with decks (the web's sample decks) points at studying one on the Dashboard;
  a library with none (the desktop) points at creating a deck.
  Constraints: `libs/core-react` has no platform flag, so the next step follows the library's decks.
  The second pass starts only after every first-pass grade has reached the intro host.
  The real completion screen is unchanged for real lessons.
  Copy goes through Lingui in every locale (`agents/I18N.md`).
  Done when tests show the second pass with every card and longer intervals than the first, and the finish
  screen's next step for a library with and without decks.
  `bun run check:push` passes.
  Commit: Show the intro's cards again when each comes due
  Depends on: 1

- [x] 3. Open the intro by itself on a device set up from scratch
  Goal: Record a device-local onboarding state and open the intro dialog by itself while it is offered.
  Keep the state in `libs/core-react`, in a `localStorage` key of its own, so `libs/srs-react` and
  `libs/app-react` can both read it.
  First setup from scratch writes "offered", on the web (`apps/web/src/components/web-setup.tsx`) and the desktop.
  Joining a sync space writes nothing, and a device with no state gets no onboarding.
  While the state is "offered", the Dashboard (`libs/app-react/src/lib/routes/_.dashboard.tsx`) opens the intro
  dialog whenever it opens, which is right after setup and at each app start.
  The lesson dialog is mounted only there, so the Dashboard is the one place the intro can open.
  Replace item 1's stand-in with the invitation screen.
  Its copy: "New to spaced repetition? Learn how it works in 5 cards, about a minute."
  Start begins the first pass; Skip, Escape, and the close control write "skipped" and close.
  A confirmed close during either pass also writes "skipped".
  Reaching the intro's finish screen writes "completed".
  Write `docs/specs/ONBOARDING.md`: availability, the dialog and its invitation, skipping, and the intro's passes and
  finish.
  Register it with the assistant's help corpus (`docs/decisions/SPECS-AS-ASSISTANT-HELP.md`,
  `tools/generate-help-corpus.ts`), and regenerate the corpus.
  Add the key to the table in `docs/decisions/STORAGE-BUCKETS.md` as device-local.
  Link `ONBOARDING.md` from `INTERFACE-SETTINGS.md` §First Setup.
  Constraints: no replay entry (question 3); no `apps/mobile` change.
  A web "clear data" reruns setup, which writes the state again.
  The dialog must not open over a real lesson; it opens only while no lesson is open.
  Playwright suites that set up from scratch now meet the dialog; skip it in the shared setup flow
  (`libs/e2e/src/ui-flows.ts`) and list the suites for the human to run.
  Done when tests show the dialog opening after setup from scratch and again on a later start while still offered.
  They show none after a join or with no state, and none after skipping or finishing.
  `bun run check:docs` and `bun run check:push` pass.
  Commit: Open the intro by itself on a device set up from scratch
  Depends on: 2

- [x] 4. Hint at the grades on the first real lesson
  Goal: The first real lesson a device starts, in any deck, shows one line on the grade buttons.
  The line: "The better you remembered, the later you'll see it again".
  Its completion screen says when the graded cards return, from the earliest due date the session graded.
  It shows only when the onboarding state is "offered" or "skipped", never "completed".
  The hints stay for that whole lesson; once it closes, no later lesson shows them.
  Quitting the app during it leaves them for the next lesson.
  Add both to `docs/specs/ONBOARDING.md`, and a pointer from `docs/specs/LESSONS.md` §Grading and §Completion.
  Constraints: a device with no onboarding state gets no hint.
  The intro itself never shows the hint.
  Done when tests show the hint on the first lesson after setup from scratch and not on the second.
  They also show no hint after a completed intro, and the completion line naming when the cards return.
  `bun run check:push` passes.
  Commit: Hint at the grades on the first real lesson
  Depends on: 3

- [x] 5. Say when the next card is due on an empty Dashboard
  Goal: When nothing is due, the Dashboard says when the next card is ("Next card in 14 h") instead of only zeros.
  Add the earliest due time of a learn or review card that is not due yet to `LessonsResult`
  (`libs/srs/src/lib/lessons.ts`), or null when there is none.
  Compute it on both hosts: `libs/db-sqlite` for the web and `crates/koloda/src/repo/lessons.rs` for the desktop.
  Regenerate the host TS types (`docs/decisions/HOST-COMMANDS.md`).
  Show it in the Dashboard's `Lessons` when every amount is zero.
  Describe it in `docs/specs/LESSONS.md` §Lessons Overview.
  Constraints: untouched cards do not count.
  Extend the existing read so it refreshes with the lessons query; add no query key.
  The phone's lessons read gains the field and ignores it; it must still build.
  Done when repo tests on both hosts agree on the due time, and a `Lessons` test shows the line.
  `bun run check:push` passes.
  Commit: Say when the next card is due on an empty Dashboard
  Depends on: none

- [x] 6. Write the intro cards in every interface language
  Goal: Replace item 1's placeholder cards with 4–5 cards about the method itself,
  for example "What happens when you grade Again?", in every locale in `LOCALES`.
  The cards never mention FSRS, algorithms, or templates.
  Item 1's tests run on the real cards.
  Constraints: content only; the human may edit the text before landing.
  Done when every locale has every card, and `bun run check:push` passes.
  Commit: Write the intro cards in every interface language
  Depends on: 1

## Outcome

On the web and the desktop, a device set up from scratch opens the intro dialog on the Dashboard by itself.
It opens on an invitation with Start and Skip, and keeps opening at each start until skipped or finished.
A device that joined a sync space, or was set up before this change, has no onboarding state and never sees it.
The state is device-local, in `localStorage` (`koloda-onboarding`), listed in `docs/decisions/STORAGE-BUCKETS.md`.

The intro runs in the real lesson dialog on five built-in cards held in memory, through an in-memory intro host.
It saves nothing and counts toward nothing.
A card graded "Again" returns in the first pass.
"Later…" then moves each card's timestamps back to its due date, and a second pass shows every card with longer
intervals (question 10).
The finish screen states the method and points at a deck on the Dashboard, or at creating one when there is none.

A device that skipped the intro gets a line under the grade buttons on its first real lesson.
That lesson's completion screen also says when its graded cards come back.
An empty Dashboard says when the next card is due, from a new `nextDueAt` in the lessons read on both hosts,
with shared repo cases.

Changes from the approved Plan, each recorded above:

- Item 2 skips to each card's due date instead of one day (question 10).
- The finish screen's next step follows whether the library has decks, since the shared UI has no platform flag.
- The intro opens from the Dashboard, the only mount of the lesson dialog, rather than on any route.
- `nextDueAt` joined `TIMESTAMP_FIELD_KEYS`, so the desktop and the phone revive it as a date.

Not run: the Playwright suites, which now skip the intro in their shared setup flows (`skipLessonIntro`),
and any manual check.
`deck-details.test.tsx` in `apps/mobile` timed out twice inside the full gate and passed alone; this task does not
touch it.

The first land's CI caught a lessons stub in `libs/assistant-react` without `nextDueAt`; the local incremental
typecheck had passed. A fix commit added the field before the task was archived again.

Spec: docs/specs/INTERFACE-SETTINGS.md, docs/specs/LESSONS.md, docs/specs/ONBOARDING.md
Review: not run
Change rounds: 0

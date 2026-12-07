# Onboarding

Status: draft
Guides: docs/specs/LESSONS.md, docs/specs/INTERFACE-SETTINGS.md, docs/decisions/STORAGE-BUCKETS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md
Flow: local

## Intent

Offer a newcomer a short intro lesson that shows how spaced repetition works.
A person who has never used the method meets a new app and a new method at once.
Nothing explains how studying works.
First setup asks for language and color scheme, then opens the Dashboard
(`docs/specs/INTERFACE-SETTINGS.md` §First Setup).
On the desktop the Dashboard is empty: one algorithm, one template, no decks.
On the web it has sample decks, but nothing says how studying them works.

Done when a user who has not finished or dismissed the intro sees an invitation on the Dashboard.
The intro runs a lesson on built-in cards, shows cards returning after a simulated day, and ends with a next step.
It leaves no deck, review, or count behind.
After it is finished or dismissed, the invitation is gone and the intro can still be replayed.

Source: brief `tasks/backlog/onboarding.md`, read at `main` commit `e81eb68b`, from a design discussion on 2026-11-15.
The discussion predates the mobile app.

## Scope

In, decided in the brief:

- Onboarding is never forced.
  The user is not dragged into an activity after setup.
  They land on the real Dashboard and choose.
- Availability depends on the user, not the library.
  Onboarding is offered until the user has finished or dismissed it, whether or not decks exist.
  It works the same on the web and the desktop.
- The intro is an ephemeral lesson.
  It runs on built-in cards held in memory.
  It creates no deck, saves no reviews, and does not count toward today's totals or daily limits.
  Nothing of it syncs.

In, proposed in the brief and not yet confirmed (questions 1–5):

- Invitation: a dismissible panel at the top of the Dashboard.
  Draft copy: "New to spaced repetition? Learn how it works in 5 cards, about a minute."
  After dismissal the intro stays reachable from a permanent entry and can be replayed.
- Intro lesson shape:
  1. First pass: the user grades 4–5 built-in cards.
     The grade buttons show real intervals, and a card graded "Again" returns within the lesson.
  2. "One day later…": a simulated time skip.
     The remembered cards return, and the buttons now offer longer intervals.
  3. Finish: one sentence stating the method, then a pointer to the next step.
     That is the sample decks on the web, and "Create a deck" on the desktop.
- Intro content: cards about the method itself, for example "What happens when you grade Again?".
  It is authored per interface language.
- Hints on the first real lesson.
  The first lesson a user ever starts, in any deck, gets one line on the grade buttons:
  "The better you remembered, the later you'll see it again".
  Its finish screen says when the cards return.
  This covers a user who ignored the invitation.
- "Nothing due" state: the Dashboard says when the next card is due ("Next card in 14 h") instead of only zeros.

Out:

- Intro slides, forgetting-curve diagrams, and a coach-mark tour.
- Any mention of FSRS, algorithms, or templates; the seeded defaults cover a newcomer.

Rejected in the brief:

| Idea | Why |
| --- | --- |
| Forced lesson straight after setup | Users can be annoyed at being dragged into an activity |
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

- [ ] 1. Do the proposed invitation, lesson shape, content, first-lesson hints, and "nothing due" state all belong
  in this task, or do some split off? — open
- [ ] 2. Where does the "finished or dismissed" state live: a synced user setting, or device-local
  (`docs/decisions/STORAGE-BUCKETS.md`)? — open
- [ ] 3. Where does the permanent entry for replaying the intro sit: settings, the nav, or elsewhere? — open
- [ ] 4. Does the first-real-lesson hint still show for a user who completed the intro? — open
- [ ] 5. Does the phone get the same invitation and intro, and what is its first-run starter content? — open
- [ ] 6. How does the intro run: its own jotai store with in-memory queries, or a mode of the global lesson state?
  And how does it fake the day skip: an injected clock, or due dates shifted back? — open
- [ ] 7. Is the intro specced as a new `docs/specs/ONBOARDING.md`, or as sections of `LESSONS.md` and
  `INTERFACE-SETTINGS.md`? — open
- [ ] 8. Who writes the intro cards' text in each interface language? — open

## Plan

To be written once the open questions are answered.

## Outcome

<what shipped>

Spec: <comma-separated paths under docs/specs/, or none — reason>
Review: <findings by tier with the rule each cites, none, or not run>
Change rounds: <N>

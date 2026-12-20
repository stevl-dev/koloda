# Lessons audit fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/LESSONS.md, docs/specs/LESSON-SESSION.md, docs/specs/LEARNING-SETTINGS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/CACHE-REFRESH.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/VERIFY.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md
Flow: local

## Intent

Settle every finding of the second lessons audit (`lessons`, LES) as one task.

- The report (`lessons` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
  The previous lessons audit is `tasks/archive/lessons-audit.md`; every one of its fixes still holds.
- Since the report, `4f792c4d` split the lesson session out of LESSONS.md into `docs/specs/LESSON-SESSION.md`.
  Triage checked every finding again at `0e2c15e7`, where this task branches; all ten still hold.
  Line numbers below are at `0e2c15e7`, and spec citations follow the split.
- The report's cross-reference MOB-2 (the phone's lesson close refreshed two keys by hand) is fixed:
  `3a962a78` in `mobile-app-audit`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

The report's verdict: healthy.
One session engine runs every host, 17 shared repo cases pin lesson counts and draws on both hosts,
and the typed-answer diff is one function with tests on both renderers.
The gaps are at the edges the newer work did not reach.

Done when:

- "Continue" has focus whenever a card without a type field appears, on the first card and every later one;
- the narrow Dashboard shows the decks as the deck list's tree, with its collapsed decks;
- the phone's Lessons tab shows cards that came due without a pull to refresh;
- the phone shows a lesson's load error, and the specs describe the phone's tap on a card;
- a lesson amount cannot exceed its available count on any host, by the reducer rather than each input;
- LESSON-SESSION.md points to LEARNING-SETTINGS.md for what a typed answer counts, and the missing-text mark uses a
  background token.

## Scope

In: every finding below.
Out: the phone's deck tree and its next due line (deferred handoffs, `tasks/DEFERRED.md:79` and `:87`);
the device-check handoffs for lessons, which need the apps.

### Spec violation

- LES-1. Spec violation, Should-fix: "Continue" is not focused when the second and later cards appear.
  Decision: fixed by item 1.
  - LESSON-SESSION.md §Submitting a Card (`:176`): "If there is no type field to focus, 'Continue' is focused when
    the card appears."
  - `libs/srs-react/src/lib/lessons/lesson-footer.tsx:48-52` focuses `submitRef` in an effect keyed on
    `firstInputFieldId` and `isFormSubmitted`.
    The button (`:84`) sits in an `AnimatePresence mode="wait"` (`:76-89`) under `Fade`, whose exit takes 0.25 s
    (`libs/ui/src/lib/primitives/animations/fade.tsx:18-19`).
  - After a grade, the grades fade out first, so the new "Continue" mounts 0.25 s after the effect ran and found
    `submitRef.current` null.
    The first card works only because nothing is exiting then.
    "Good" (`lesson-card-grades.tsx:29`), "Continue" after the intro (`lesson-footer.tsx:93`), and "Close" (`:100`)
    use `autoFocus` on mount and are not affected.
  - Effect: on a deck of reveal-only cards, focus is lost after the first grade; Tab starts from the dialog's top.
    Space and Enter still submit through the global hotkey, which hides it from the keyboard e2e flow:
    `apps/web-e2e/src/lesson-controls.spec.ts:126-130` focuses the dialog itself, and no spec uses `toBeFocused`.
  - Not confirmed in a running app by the audit.
- LES-2. Spec violation, Should-fix: the narrow Dashboard lists decks flat, without the tree or collapsing.
  Decision: fixed by item 2.
  - LESSONS.md §Lessons Overview (`:63`): "The decks show as the deck list's tree and share its collapsed decks
    (DECKS.md §Listing and Navigation)."
    Sorting is the only stated reason to go flat.
  - `libs/srs-react/src/lib/lessons/lessons.tsx:36` renders `LessonsList` when the window is not wide.
    `lessons-list.tsx:11` builds rows with `toLessonTableRows(data)`, the flat projection, and renders no depth dots
    and no collapse control.
  - The wide table builds the tree from `collapsedDecksAtom` with `toLessonTreeRows`
    (`lessons-table.tsx:24-32`, `:48-52`), and `LessonsTitleCell` (`lessons-table-cell.tsx:63`) shows the dots and the
    toggle.
  - The nested-decks plan named only `lessons-table.tsx` for the overview (`tasks/archive/nested-decks.md`).
  - Effect: in a narrow window, a parent and its subdecks show as unrelated rows, and the parent's counts include its
    subdecks' cards, so the same cards appear in several rows with no hint why.
- LES-3. Spec violation, Should-fix: the phone's Lessons tab never refreshes its counts on the clock.
  Decision: fixed by item 3.
  - LESSONS.md §Mobile App (`:134`): the tab "lists the same rows as the Dashboard (§Lessons Overview)";
    §Lessons Overview (`:70`): "The counts refresh every minute while the Dashboard is open".
    §Mobile App lists what the phone does differently and does not exclude this.
  - `apps/mobile/src/components/lessons-list.tsx:21-22` queries counts and totals with no `refetchInterval`;
    `git grep -n 'refetchInterval\|focusManager' -- apps/mobile/src` finds nothing, and the phone's `QueryClient`
    (`apps/mobile/src/app/_layout.tsx:104`) has no focus refetch.
    The tab stays mounted, so only pull to refresh, a closed lesson, or a sync event refetches.
  - Web and desktop got the minute refresh in `a5991e3a` (`lessons-audit`, `lessons.tsx:23-27`).
  - Effect: opened in the morning, the tab still shows last night's counts; rows with cards now due say nothing is
    due, and a count of zero starts nothing, so no lesson starts until the user thinks to pull the list.
- LES-4. Spec violation, Later: a failed lesson load on the phone shows a fixed message, not the error.
  Decision: fixed by item 5; the phone shows the error (the human, question 2).
  - LESSON-SESSION.md §Completion (`:236`): "The content area shows the load error instead of 'Done'."
    §Mobile App names no exception.
  - `apps/mobile/src/lesson/lesson-screen.tsx:57` shows `mobile.lesson.load-failed` ("The lesson could not load.")
    whatever `loadError` holds.
    Desktop and web format the error (`libs/srs-react/src/lib/lessons/lesson-completion.tsx:27-28`), as the phone's
    other error screens do (`apps/mobile/src/app/_layout.tsx:131`).
- LES-5. Spec violation, Later: LESSON-SESSION.md §Mobile App does not describe tapping the card to reveal it.
  Decision: fixed by item 5.
  - §Submitting a Card says "Continue" submits; §Mobile App (`:255`) lists the phone's differences without the tap.
  - `apps/mobile/src/lesson/card-fields.tsx:31-37` makes the whole card a press target that submits when the card has
    no typed field (label "Card; tap to show the answer"), and only closes the keyboard when it has one.

### Risk

- LES-6. Risk, Later: the amount cap lives only in each host's input.
  Decision: fixed by item 4.
  - LESSON-SESSION.md §Init (`:71`): "Each field is capped at the available count for that type."
  - `amountUpdated` (`libs/srs-react/src/lib/lessons/lesson-reducer.ts:221-228`) stores any number, only turning NaN
    into zero.
  - The cap is held twice by convention: web's `NumberField maxValue` (`lesson-init-amount-input.tsx:35`) and the
    phone's `Math.max(0, Math.min(..., availableCount))` (`apps/mobile/src/lesson/lesson-init.tsx:45-51`), whose WHY
    says "the reducer caps nothing".
    The reducer is where the other session rules live.

### Improvement

- LES-7. Improvement, Later: LESSON-SESSION.md restates three typed-answer rules that LEARNING-SETTINGS.md owns.
  Decision: fixed by item 6.
  - Rule: `agents/FUNCTIONAL-SPECIFICATIONS.md` (One home per rule).
  - LESSON-SESSION.md §Field Operations: "Leading and trailing whitespace never counts." (`:133`), "A difference that
    does not count is not marked." (`:146`), "With the diff turned off, the whole answer is shown as incorrect,
    without marks." (`:147`).
  - LEARNING-SETTINGS.md §Typed Answers owns them: `:143`, `:145`, and the off bullet at `:128`.
- LES-8. Improvement, Later: the missing-text mark paints a foreground token as a background.
  Decision: fixed by item 7.
  - Rule: `agents/CSS.md` (Adding a new token: pair `--color-*` with the matching prefix).
  - `libs/srs-react/src/lib/lessons/lesson-card-field-text-diff.tsx:26` uses `bg-fg-error/15`, the only `bg-fg-*`
    class in `libs`.
    `--fg-error` is set in `libs/ui/src/lib/styles/scheme-light.css:16` and `scheme-dark.css:14`, bridged at
    `global.css:39`.
- LES-9. Improvement, Later: `toLessonTableRows` keeps a WHY about a caller it no longer has.
  Decision: fixed by item 7.
  - `libs/srs/src/lib/lessons.ts:55-56` justifies the all-decks row first by "the old UNION ALL … ORDER BY id NULLS
    FIRST shape" and "LessonsTable pins row '0'".
  - Its callers are the two flat lists (`libs/srs-react/src/lib/lessons/lessons-list.tsx:11`,
    `apps/mobile/src/components/lessons-list.tsx:30`); LessonsTable builds its rows with `toLessonTreeRows`.
    After item 2, only the phone calls it; LESSONS.md §Mobile App (`:134`) is why its all-decks row comes first.

### Product decision

- LES-10. Product decision, Later: today's progress on the Dashboard does not follow the learning-day rollover.
  Decision: fixed by item 3; today's totals refresh with the counts (the human, question 1).
  - The counts refetch every minute (`lessons.tsx:23-27`), but today's totals
    (`libs/srs-react/src/lib/components/learned-today.tsx:52`) refetch only on a close or a card or review write
    (`libs/core-react/src/lib/cache-refresh.ts:22-26`, through `LESSONS`).
  - LESSONS.md §Today's Progress (`:86`) promises only "Closing a lesson refreshes these figures."
  - Effect: with the Dashboard open across Day starts at, it keeps yesterday's totals against today's limits.
    Lesson init is unaffected: it refetches the stale entry and waits for it (`use-lesson-session-core.ts`).

### Resolved deferred entries

None. The lesson entries in `tasks/DEFERRED.md` are device-check handoffs and the two phone handoffs named in Out.

## Open questions

- [x] 1. LES-10: should today's progress refresh with the counts, every minute, on the Dashboard and the phone's
  Lessons tab? — yes, in item 3, with LESSONS.md §Today's Progress saying so (the human)
- [x] 2. LES-4: show the phone's load error as desktop and web do, dropping `mobile.lesson.load-failed`, or keep the
  fixed message and state it in LESSON-SESSION.md §Mobile App? — show the error, in item 5 (the human)
- [x] 3. Item 1 adds a `toBeFocused()` step to `lesson-controls.spec.ts` in both e2e suites.
  May the implementing session run those two specs? — yes, one at a time as each README says (the human).
  On 2026-12-20 the human approved running them in that session; a later session asks again before it runs them
  (`AGENTS.md`, Verification).

## Plan

- [x] 1. Focus "Continue" whenever a card without a type field appears (LES-1)
  Goal: in `libs/srs-react/src/lib/lessons/lesson-footer.tsx`, give the card's "Continue" button `autoFocus` when
  `firstInputFieldId` is unset, as the grade and Close buttons do, and drop the focus effect and `submitRef` if nothing
  else uses them.
  The button mounts after the grades' exit fade, so focus on mount is focus when the card appears.
  Add a step to `lesson-controls.spec.ts` in `apps/web-e2e/src` and `apps/electron-e2e/src`, mirrored: after the
  first grade on a reveal-only card, "Continue" `toBeFocused()`; keep the flow's existing hotkey steps.
  Constraints: no change to how a type field takes focus.
  Tests: a component test in `libs/srs-react` only if it can mount the button after a real exit; otherwise the e2e
  step is the home (`agents/TESTING.md`, One home per behavior).
  Done when: the `srs-react` tests, both e2e specs, each run alone (question 3), and `bun run check:changed` pass.
  Found while implementing: the check is its own test in `lesson-controls.spec.ts`, on cards of a template whose Back
  is revealed (`createRevealTemplate` in `libs/e2e`), since the flow's cards type their answer.
  Without the fix it failed on the second card; with it, both suites passed on 2026-12-20.
  No component test: jsdom runs no exit fade, so it could not see the late mount.
  Commit: Focus "Continue" whenever a card without a type field appears (body: `Escapes: 7785e27b`)
  Depends on: none

- [x] 2. Show the narrow Dashboard's decks as a tree (LES-2)
  Goal: `libs/srs-react/src/lib/lessons/lessons-list.tsx` builds its rows with
  `toLessonTreeRows(data, new Set(collapsedIds))` from `collapsedDecksAtom`, and each deck row shows its depth dots
  and, for a deck with subdecks, the collapse toggle, as `LessonsTitleCell` does; share the title cell's parts rather
  than copying them.
  The all-decks row stays first.
  Tests: a new `lessons-list.test.tsx`: a subdeck lists under its parent, and collapsing the parent hides it in both
  the narrow list and, through the shared atom, the deck list's state.
  Done when: the `srs-react` tests and `bun run check:changed` pass.
  Found while implementing: the table cell and the list share `LessonsDeckTitle` (`lessons-table-cell.tsx`).
  The narrow list's titles now start at the row's edge instead of its center, so the dots read as indentation.
  Commit: Show the narrow Dashboard's decks as a tree (body: `Escapes: nested-decks`)
  Depends on: none

- [x] 3. Refresh the phone's lesson counts every minute and on return to the app (LES-3, LES-10)
  Goal: in `apps/mobile/src/components/lessons-list.tsx`, the counts query refetches every minute, as the Dashboard's
  does, with the same WHY; both the counts and today's totals refetch when the app returns to the foreground
  (`AppState` `active`, as `apps/mobile/src/components/boot.tsx:77` listens), in the tab, not through a global
  `focusManager`.
  Today's totals also refetch every minute on the Dashboard (`libs/srs-react/src/lib/components/learned-today.tsx`)
  and the phone's tab (question 1), and LESSONS.md §Today's Progress says they refresh with the counts.
  LESSONS.md §Mobile App says the tab refreshes on return to the app. Run `bun run gen:help`.
  Tests: Jest cases in `apps/mobile/src/components/lessons-list.test.tsx` under fake timers: a count that comes due
  shows after a minute, and after an `AppState` change to `active`; a Vitest case that the Dashboard's totals refetch
  after a minute.
  Done when: the `mobile` and `srs-react` tests, `bun run check:docs`, and `bun run check:changed` pass.
  Found while implementing: the phone's two new cases failed without the change. Today's totals on the phone refresh
  every minute too, with the counts.
  Commit: Refresh the phone's lesson counts on the clock and on return to the app (body: `Escapes: a5991e3a`)
  Depends on: none

- [x] 4. Cap lesson amounts in the reducer (LES-6)
  Goal: `amountUpdated` (`libs/srs-react/src/lib/lessons/lesson-reducer.ts`) stores each amount between 0 and
  `setup.available[type]`, NaN as 0, with an INVARIANT comment naming LESSON-SESSION.md §Init.
  Drop the phone's clamp in `apps/mobile/src/lesson/lesson-init.tsx` and rewrite its WHY; web's `NumberField maxValue`
  stays, since it shapes the field's stepper.
  Tests: reducer cases in `lesson-reducer.test.ts` for above the available count, negative, and NaN; drop any phone
  test that pins its own clamp, if the reducer case replaces it.
  Done when: the `srs-react` and `mobile` tests and `bun run check:changed` pass.
  Commit: Cap lesson amounts in the reducer
  Depends on: none

- [x] 5. Show the phone lesson's load error and describe its tap to reveal (LES-4, LES-5)
  Goal: `apps/mobile/src/lesson/lesson-screen.tsx` shows `formatAppError(loadError, _, ERROR_MESSAGES["db.get"])` in
  place of `mobile.lesson.load-failed` (question 2), and the unused key leaves the en and ru catalogs
  (`agents/I18N.md`).
  LESSON-SESSION.md §Mobile App gains: a tap on a card without a type field reveals it, as "Continue" does; on a card
  with one, a tap only closes the keyboard. Run `bun run gen:help`.
  Tests: a case in `apps/mobile/src/lesson/lesson-screen.test.tsx` that a failed load shows the error's message.
  Done when: the `mobile` tests, `bun run check:docs`, and `bun run check:changed` pass.
  Commit: Show the phone lesson's load error and describe its tap to reveal (body: `Escapes: eb7ebc8d`)
  Depends on: none

- [x] 6. Point the lesson spec to the learning settings for what a typed answer counts (LES-7)
  Goal: LESSON-SESSION.md §Field Operations keeps the marks (wrong, extra, missing, the "empty" label) and drops the
  three restated rules (`:133`, `:146`, `:147`), pointing to LEARNING-SETTINGS.md (§Typed Answers) for whitespace,
  what does not count, and the off setting. Run `bun run gen:help`.
  Constraints: docs only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Point the lesson spec to the learning settings for what a typed answer counts
  Depends on: none

- [x] 7. Give the missing-text mark its own background and fix a stale WHY (LES-8, LES-9)
  Goal: add a `bg-*` token for the missing-text mark, derived with `color-mix` from the error color, in both scheme
  files and the `@theme` bridge (`libs/ui/src/lib/styles/`), and use it in `lesson-card-field-text-diff.tsx` in place
  of `bg-fg-error/15`, as `agents/CSS.md` (Adding a new token) says; check whether the color themes need it too.
  In `libs/srs/src/lib/lessons.ts`, restate why `toLessonTableRows` puts the all-decks row first (LESSONS.md §Mobile
  App), without the old SQL shape or LessonsTable.
  Done when: the `srs-react` and `srs` tests and `bun run check:changed` pass.
  Found while implementing: the token is `bg-lesson-diff-missing`, the same 15% of the error color as before, so the
  mark looks unchanged; the color themes set the error color, not this token, so they need nothing.
  Commit: Give the missing-text mark its own background token and fix a stale WHY
  Depends on: 2

## Outcome

All 10 findings are settled; nothing is left for `tasks/DEFERRED.md`.

- "Continue" takes focus as it mounts, so it has focus on every card without a type field (LES-1); a new
  `lesson-controls.spec.ts` test, which failed on the second card before the fix, passed on web and desktop.
- The narrow Dashboard shows the deck tree with the deck list's collapsed decks, sharing `LessonsDeckTitle` with the
  table; its titles now start at the row's edge (LES-2).
- The phone's Lessons tab refreshes its counts and today's progress every minute and on return to the app; today's
  progress also refreshes every minute on the Dashboard (LES-3, LES-10, the human's answer).
- The reducer caps each amount at its available count; the phone's copy of the cap is gone (LES-6).
- The phone shows a lesson's load error, and `mobile.lesson.load-failed` is gone (LES-4); LESSON-SESSION.md describes
  the phone's tap on a card (LES-5) and points to LEARNING-SETTINGS.md for what a typed answer counts (LES-7).
- The missing-text mark uses `bg-lesson-diff-missing` (LES-8), and `toLessonTableRows` states its real reason (LES-9).

Spec: docs/specs/LESSONS.md, docs/specs/LESSON-SESSION.md
Review: none
Change rounds: 0

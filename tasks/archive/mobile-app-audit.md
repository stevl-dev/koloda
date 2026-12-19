# Phone app audit fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/CACHE-REFRESH.md, docs/specs/DECKS.md, docs/specs/LEARNING-SETTINGS.md, docs/specs/ALGORITHMS.md, docs/specs/TEMPLATES.md, docs/specs/ASSISTANT-SETTINGS.md, docs/specs/AI-PROVIDERS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle every finding of the phone app audit (`mobile-app`, MOB) as one task.

- The audit covered the TypeScript and React side of `apps/mobile`; the Rust façade was a separate audit.
- The report (`mobile-app` in the audit round of 15-16 Dec 2026) was written at `5137e7bb` (`main`).
- `media-audit-fixes` fixed MOB-3 and MOB-7, and `mobile-rust-host-commands-audit` fixed MOB-5 (as MOBR-5);
  they are listed below as skipped.
- Findings of other audits in that round that are the same defect are taken here too, so the later tasks for those
  areas skip them as fixed here: `templates` TPL-1, `learning-settings` LSET-1, and the `algorithms` audit's addendum
  to MOB-1 (stale "blank title" device checks).

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- every phone edit screen, Deck details included, saves from the header and asks before leaving with unsaved edits,
  and that leave question has a test;
- the specs' §Mobile App sections and the README device checks describe that pattern, not Save and Discard;
- closing a lesson on the phone refreshes the deck's cards, review history, and statistics;
- a sync that cannot start says why in words, not an error code;
- the phone README says what the app does not own.

Triage checked each finding again at `4a611cb9`, where this task branches.
Since `5137e7bb`, `card-variants`, `card-tags`, `media-audit-fixes`, and `mobile-rust-host-commands-audit` landed.
Line numbers below are at `4a611cb9`.

The human decided MOB-1: the header Save with a leave question is the phone's pattern, and Deck details moves to it.

The report's verdict: a sound, thin host over the shared libraries that honours MOBILE-HOST, with no Must-fix.
Domain logic comes from the shared libraries, secrets stay out of JS state, i18n is clean, and tests use real queries
over a fake façade.
The gaps are a half-finished form redesign the specs and device checks no longer describe, a lesson close that skips
the shared refresh, and a raw error code on the sync screen.

## Scope

In: every finding below.
Out: the Add and Edit card forms (`card-form.tsx`) keep their bottom submit; going back discards a draft without
asking, as CARDS.md §Mobile App says.
Out: other findings of the `templates`, `learning-settings`, and `algorithms` audits; their own tasks take them.

### Spec violation

- MOB-1. Spec violation, Should-fix: the phone's edit screens save from the header and ask before leaving, but the
  specs and device checks still describe Save and Discard below the form, and Deck details still has them.
  Decision: fixed by items 3 and 4. TPL-1 and LSET-1 are the same defect.
  - `apps/mobile/src/components/form-header-actions.tsx:19-49` draws a header Save and, through `usePreventRemove`,
    asks "discard or keep" before a dirty screen is removed.
    `settings-learning.tsx:242`, `preset-editor.tsx:359`, `template-editor.tsx:472`, `settings-assistant.tsx:159`,
    `edit-ai-profile.tsx:136`, `ai-profile-models.tsx:178`, and `add-ai-profile.tsx:98` use it.
  - `deck-details.tsx:180-200` still draws Discard and Save below the form, so the app has two patterns.
  - Introduced by the 2026-12-13 redesign (`f7aa4ca4`, `89220f6a`, `a0ead58d`, `bcc9964f`, `fcbd6ee5`), which changed
    no spec or README line.
  - Specs: `docs/specs/LEARNING-SETTINGS.md:165`, `ALGORITHMS.md:243`, `TEMPLATES.md:188`, and `DECKS.md:161` say
    "with Save and Discard below the form"; `ALGORITHMS.md:250` and `TEMPLATES.md:205-206` put a refused save's error
    "above Save"; `ASSISTANT-SETTINGS.md:108` says "Discard returns to the saved values, and leaving the screen
    discards unsaved edits".
    AI-PROVIDERS.md §Mobile App does not say the profile screens ask before leaving (see Open questions).
    "Below the form" is also layout chrome (FUNCTIONAL-SPECIFICATIONS.md §Principles).
  - The phone assistant answers from these sections (`docs/help/mobile/APP-MAP.md` points at them), so it would tell
    a user to press a Discard that is not there.
  - Device checks in `apps/mobile/README.md`: `:205` and `:249`, `:305`, `:334` ("Discard restores the saved
    values"); `:206` ("scrolls down until the error shows above the buttons"); `:309` ("after Discard opens the
    optimization screen"); `:423` ("Leaving the screen with unsaved edits drops them").
  - Addendum from the `algorithms` audit: `:324` and `:340` say a blank title "shows an error under it and adds
    nothing", but since `bcc9964f` `title-form.tsx:98` disables Add on a blank title, so the error cannot show.
- TPL-1. Spec violation, Should-fix: the phone's template editor has no Discard; TEMPLATES.md says it has.
  Decision: fixed by item 4, as MOB-1.
  - `TEMPLATES.md:188`, `:205-206`, and `:142` (§Editing Templates: "Discard restores the last saved values");
    `template-editor.tsx:472` renders `FormHeaderActions`; README `:334`.
- LSET-1. Spec violation, Should-fix: the phone's Learning settings have no Discard and save from the header;
  LEARNING-SETTINGS.md says Save and Discard below the form.
  Decision: fixed by item 4, as MOB-1.
  - `LEARNING-SETTINGS.md:165` and `:156`; `settings-learning.tsx:240-249`; README `:205-206`.

### Risk

- MOB-2. Risk, Should-fix: closing a lesson on the phone refreshes two lesson keys instead of the `cards` and `reviews`
  kinds.
  Decision: fixed by item 1.
  - `apps/mobile/src/lesson/lesson-screen.tsx:44-45` invalidates `queryKeys.lessons.all()` and
    `queryKeys.lessons.todayReviewTotals()` by hand.
  - `docs/decisions/CACHE-REFRESH.md:12` ("A component does not list query keys for a write") and `:15` ("A lesson
    refreshes once, when it closes"); desktop's `libs/srs-react/src/lib/lessons/use-lesson-close.ts:31` calls
    `refreshKinds(queryClient, ["cards", "reviews"])`, whose `reviews` row already covers the lesson keys
    (`libs/core-react/src/lib/cache-refresh.ts:45`).
  - Effect: after a phone lesson, the deck's card list, a card's view and review history, deck totals, and statistics
    keep their pre-lesson state until something else refetches them.
  - The shared `useLessonClose` also writes onboarding state, which the phone does not have (ONBOARDING.md
    §Mobile App), so the phone calls `refreshKinds` itself.
  - Introduced by `eb7ebc8d` (the phone's first lesson screen).
- MOB-3. Risk, Should-fix: the phone never swept card attachments.
  Decision: skipped, fixed in `media-audit-fixes` (as MEDIA-6).
- MOB-4. Risk, Should-fix: a sync that cannot start shows a raw error code.
  Decision: fixed by item 2.
  - `apps/mobile/src/components/sync-panel.tsx:35-37` puts `start.error.message` into `mobile.sync.start-failed`;
    an `AppError`'s message is its code (`libs/app/src/lib/error.ts`, `super(code)`).
    Every other screen uses `formatAppError`, e.g. `sync-devices.tsx`.
  - Introduced by `1b636e05` (the phone's first sync screen).
- MOB-5. Risk, Later: the phone dropped sync engine `error` events without a trace.
  Decision: skipped, fixed in `mobile-rust-host-commands-audit` (as MOBR-5); `apps/mobile/src/host/sync-events.ts:23-26`
  now logs them.

### Improvement

- MOB-6. Improvement, Later: the leave question is never tested.
  Decision: fixed by item 3.
  - `apps/mobile/src/test/jest-setup.ts:22-23` replaces `form-header-actions` and `header-button` with stand-ins in
    every suite (`apps/mobile/src/test/form-header-actions.tsx` draws Save only), so `usePreventRemove` and its Keep
    and Discard branches never run.
  - `grep -rln 'mobile.form.leave\|usePreventRemove' apps/mobile/src --include=*.test.tsx` finds none.
- MOB-7. Improvement, Later: the phone built the `attachment_file` query key by hand.
  Decision: skipped, fixed in `media-audit-fixes`; `sync-events.ts:18` now uses `queryKeys.attachments.file(id)`.
- MOB-8. Improvement, Later: the phone README has no `Does NOT own` section.
  Decision: fixed by item 5.
  - `apps/mobile/README.md` headings are Where it sits, Platform setup, Running, Device checks, Findings;
    `agents/AUDIT.md` and `agents/INDEX.md` (§Always-available background) expect package READMEs to state their
    boundaries there, as `apps/electron-react/README.md` does.

### Product decision

- The pattern behind MOB-1. Decision: the header Save with a leave question (the human, at triage).

### Resolved deferred entries

- `tasks/DEFERRED.md:118` "find why `card-markdown.test.tsx`'s alt-text test fails at random"
  (Source: `tasks/archive/ios-port.md`): fixed by `1e46b588` ("Wait for the decode before failing it in the card
  image test"). The Archive commit removes it.

## Open questions

- [x] On Android the header button draws nothing, so Save is missing from every header-Save screen and the title
  forms' Add and Clone are missing too.
  Found on the emulator at `12561085`: `Stack.Toolbar.Button` logs "Stack.Toolbar.Button on Android requires an
  ImageSourcePropType icon" and renders no button; `apps/mobile/src/components/header-button.tsx` passes text only.
  Introduced by `bcc9964f`; item 3 extended it to Deck details, which could save on Android before.
  Fix in this task, before landing? — yes, item 6 (the human).
- [x] AI-PROVIDERS.md §Mobile App does not say that the add, edit, and allowlist screens ask before leaving with
  unsaved edits; the spec is at the help corpus's 16 KB limit per topic, so the sentence needs room made first
  (trim or split the spec) — trim three restated sentences now, item 7 (the human).

## Plan

- [x] 1. Refresh cards and reviews when a phone lesson closes (MOB-2)
  Goal: in `apps/mobile/src/lesson/lesson-screen.tsx`, replace the two `invalidateQueries` calls in the effect's
  cleanup with `refreshKinds(queryClient, ["cards", "reviews"])` from `@koloda/core-react`, with a WHY that points at
  CACHE-REFRESH.md as `use-lesson-close.ts` does.
  Tests: in `lesson-screen.test.tsx`, a deck's card list query observed beside the lesson refetches once the lesson
  screen unmounts.
  Constraints: do not use the shared `useLessonClose`; its onboarding write does not apply on the phone.
  Done when: `nx run @koloda/mobile:test` passes, and the new test fails with the old cleanup.
  Commit: Refresh cards and reviews when a phone lesson closes (body: `Escapes: eb7ebc8d`)
  Depends on: none

- [x] 2. Say why sync could not start on the phone (MOB-4)
  Goal: in `apps/mobile/src/components/sync-panel.tsx`, pass `formatAppError(start.error, _).message` to
  `mobile.sync.start-failed`, as `sync-devices.tsx` does.
  Tests: a sync panel test where starting fails with an `AppError` shows its message, not its code.
  Done when: `nx run @koloda/mobile:test` passes.
  Commit: Say why sync could not start on the phone (body: `Escapes: 1b636e05`)
  Depends on: none

- [x] 3. Move the phone's Deck details to the header Save, and test the leave question (MOB-1, MOB-6)
  Goal: `deck-details.tsx` renders `FormHeaderActions` in place of its Discard and Save buttons; a refused save's
  error moves to the top of the form, as on the other header-Save screens.
  Drop `mobile.decks.discard` (and `mobile.decks.save` if the header takes another label) and re-extract the catalogs.
  Update `deck-details.test.tsx` for the stand-in's Save.
  Add one test of the real `FormHeaderActions` in a stack (`renderRouter` from `expo-router/testing-library`, as
  `lesson-screen.test.tsx` does): with a dirty form, going back asks; Keep stays on the screen; Discard leaves.
  The test opts out of the `jest-setup.ts` stand-in with `jest.requireActual`.
  DECKS.md §Mobile App (`:161`) and the README's Deck details check (`:249`) ride with it.
  Constraints: the Delete deck button and its dialog stay as they are.
  Done when: `nx run @koloda/mobile:test` and `bun run check:i18n` pass.
  Found while implementing: on Android, Save is missing here until item 6, as on every header-Save screen.
  A delete leaves with the guard off, through `useCloseAfterSave`, as the preset and
  template editors do; a spec edit regenerates the phone's help corpus (`bun run gen:help`).
  Commit: Save the phone's deck details from the header
  Depends on: none

- [x] 4. Describe the phone's header Save in the specs and device checks (MOB-1, TPL-1, LSET-1)
  Goal: in LEARNING-SETTINGS.md (`:165`), ALGORITHMS.md (`:243`, `:250`), TEMPLATES.md (`:188`, `:205-206`), and
  ASSISTANT-SETTINGS.md (`:108`) §Mobile App, say the screen saves as its §Editing section says, has no Discard, and
  asks whether to discard unsaved edits when left; a refused save shows its error at the top of the form.
  Add the leave question to AI-PROVIDERS.md §Mobile App for the profile and allowlist screens (not done; see Found
  while implementing).
  Write behavior, not layout (FUNCTIONAL-SPECIFICATIONS.md §Principles).
  In `apps/mobile/README.md`, rewrite the checks at `:205-206`, `:305`, `:309`, `:334`, and `:423` to the header Save
  and the leave question, and `:324` and `:340` to "Add is disabled while the title is blank".
  Constraints: docs only; the desktop and web parts of these specs stay as they are.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Found while implementing: AI-PROVIDERS.md had 14 bytes left under the help corpus's 16 KB limit per topic
  (`tools/docs.test.ts`), so its leave sentence is not added; see Open questions.
  The README's AI profile check covers the leave question, and the Learning settings check keeps its scroll to the
  error and drops "above the buttons".
  Commit: Describe the phone's header Save in the specs and device checks (body: `Escapes: f7aa4ca4, 89220f6a,
  a0ead58d, bcc9964f, fcbd6ee5`)
  Depends on: 3

- [x] 5. Say what the phone app does not own (MOB-8)
  Goal: add a `## Does NOT own` section to `apps/mobile/README.md` after §Where it sits: domain rules and query
  logic (the `libs/*` packages), data and its persistence (`koloda` through the façade's `dispatch`), sync
  (`koloda-sync` in the façade), and secrets (the platform vault; JS loads AI keys per request only).
  Constraints: docs only.
  Done when: `bun run check:docs` passes.
  Commit: Say what the phone app does not own
  Depends on: none

- [x] 6. Draw the header button on Android
  Goal: `apps/mobile/src/components/header-button.tsx` draws its label in a `Stack.Toolbar.View` on Android, since
  `Stack.Toolbar.Button` there draws only an image icon and renders nothing for text; iOS keeps the toolbar button.
  Constraints: no screen changes; the Jest stand-in stays.
  Done when: on the Android emulator, Deck details, Learning settings, and the New preset form show Save or Add,
  disabled until something changes, and saving works; `bun run check:changed` passes.
  Commit: Draw the header button on Android (body: `Escapes: bcc9964f`)
  Depends on: none

- [x] 7. Say that the phone's AI profile screens ask before leaving (MOB-1)
  Goal: add the leave question to AI-PROVIDERS.md §Mobile App for the add, edit, and allowlist screens.
  Make room under the help corpus's 16 KB limit per topic (`tools/docs.test.ts`) by dropping three sentences the
  spec states twice (FUNCTIONAL-SPECIFICATIONS.md §Principles, One home per rule):
  `:167` (covered by `:182`, whitespace-only secrets are absent), `:171` (repeats `:155`, when validation runs), and
  `:257` (repeats `:232`, no restriction allows every catalog model).
  Regenerate both help corpora with `bun run gen:help`.
  Constraints: docs only; no rule changes meaning.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Say that the phone's AI profile screens ask before leaving (body: `Escapes: a0ead58d`)
  Depends on: 4

## Outcome

Every finding of the audit is fixed here or was fixed in `media-audit-fixes` (MOB-3, MOB-7) or
`mobile-rust-host-commands-audit` (MOB-5); TPL-1, LSET-1, and the `algorithms` audit's addendum to MOB-1 are fixed
here, and the later tasks for those areas list them as such.

- Closing a lesson on the phone refreshes the `cards` and `reviews` kinds, so the deck's cards, review history, and
  statistics are current after a lesson.
- A sync that cannot start says why in words.
- Deck details saves from the header and asks before leaving with unsaved edits, like the other edit screens; the
  leave question has a test of the real component on iOS and Android.
- The header button draws on Android; since `bcc9964f` it had drawn nothing there, so no header-Save screen could save
  and the title forms could not add or clone (found on the emulator).
- The specs' §Mobile App sections, the README device checks, and the phone's help corpus describe the header Save and
  the leave question; AI-PROVIDERS.md dropped three restated sentences to stay under the 16 KB help topic limit.
- The phone README says what the app does not own.

Checked on the Android emulator at `fd27d200`: Save and the leave question on Deck details and Learning settings, Add
on the New preset form, and the deck's cards after a lesson.
Left for later: nothing new; the README's device checks on iOS stay with the existing handoffs (`tasks/DEFERRED.md`).

Spec: docs/specs/AI-PROVIDERS.md, docs/specs/ALGORITHMS.md, docs/specs/ASSISTANT-SETTINGS.md, docs/specs/DECKS.md, docs/specs/LEARNING-SETTINGS.md, docs/specs/TEMPLATES.md
Review: not run
Change rounds: 2

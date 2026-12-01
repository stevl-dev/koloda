# Mobile emulator fixes

Status: draft
Guides: agents/TASKS.md, agents/IMPLEMENTATION-PLAN.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/DEPENDENCIES.md, agents/MARKDOWN.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/specs/LESSONS.md, libs/assistant/README.md
Flow: local

## Intent

Fix the bugs the 2026-12-01 Android emulator run found, recorded in `apps/mobile/README.md` (§Findings) at `98bd0a3f`.
That run used a debug build at `73f5ff99` on API 36, x86_64, with no desktop, sync server, or AI key.

Done when, on the phone:

- A swipe up grades Easy on a revealed card that fits the screen, as left, down, and right already grade.
- Every tab in the tab bar shows an icon, so the four unselected tabs are no longer blank.
- The status bar's icons are dark on a light screen and light on a dark one, following the app's color scheme.
- A template field dragged by its handle moves the other fields aside, and the drop keeps the new order,
  if a drag by hand still fails (question 2).
- The leave-lesson dialog shows no empty message area.
- Saving Settings → Learning with an invalid limit shows its error on screen, not below the fold.
- Choosing another provider while adding an AI profile keeps the typed title.
- Metro no longer warns of a require cycle between `assistant-engine.ts` and `conversation-runtime.ts`.

The device checks that confirm these run outside this task, with the rest (`tasks/DEFERRED.md`, `apps/mobile`).

## Scope

In: the eight findings above, each with its device check in `apps/mobile/README.md` (§Device checks)
and a unit test where the cause is in JS logic.

Out:

- Running the device checks; the human runs them (the `tasks/DEFERRED.md` handoff to run them at the tip).
- Checks the emulator run skipped: those that need desktop, a server, or a working AI key;
  feel, haptics, and Motion; the keyboard checks.
- Scrolling the template editor while a dragged row nears an edge (its own `tasks/DEFERRED.md` handoff).
- Other mobile handoffs in `tasks/DEFERRED.md`: iOS, CI Android build, release-build HTTP, optimizer,
  assistant files and mentions, shared Rust host code.

Findings, as recorded at `98bd0a3f`:

1. A swipe up never grades Easy on a revealed card that fits the screen.
   Left, down, and right grade, and so does a swipe up at the bottom of a long card.
   Not diagnosed.
   Revealing swaps Continue for the taller grade row, which shrinks the card,
   and `dragOwner` then seems to see content taller than the viewport, so the drag scrolls.
2. The tab bar has labels and no icons; Android shows only the selected tab's label when there are five,
   so the other four tabs are blank (`apps/mobile/src/app/(tabs)/_layout.tsx`).
3. The status bar's icons stay white, so they are unreadable on light screens; nothing sets a status bar style.
4. A template field's handle lifts the row and it follows the finger, but the next field does not make room
   and the drop keeps the order.
   The touches came from `adb shell input motionevent`, so a drag by hand is still to be checked.
5. The leave-lesson dialog shows an empty message area, since `Alert.alert` gets `undefined` for it.
6. Settings → Learning shows a limits error below the fold, so Save seems to do nothing.
7. Choosing another provider in a new AI profile resets the typed title.
8. Metro warns of a require cycle between `assistant-engine.ts` and `conversation-runtime.ts` in `@koloda/assistant`.

## Open questions

- [ ] 1. What does the leave-lesson dialog say under its title (finding 5)? — open.
  Proposal: "Grades you gave are kept.", which LESSONS.md (§Early Termination) already states.
  The other way is no body at all, if Android can show a title-only alert without the empty area.
- [ ] 2. Does a template field drag by hand reorder the fields (finding 4)? — open.
  The human drags by hand on the emulator before item 4 starts.
  If it works, item 4 is dropped and the finding is recorded as an `adb` artifact in §Findings.
- [ ] 3. Which Material icon does each tab show (finding 2)? — open.
  Proposal: Lessons `school`, Decks `style`, Assistant `chat`, More `more_horiz`, Settings `settings`.

## Plan

- [ ] 1. Grade Easy with a swipe up on a card that fits
  Goal: a swipe up grades Easy on a revealed card that fits the screen (finding 1).
  The pan in `apps/mobile/src/lesson/swipeable-card.tsx` asks `dragOwner` (`apps/mobile/src/lesson/swipe-grades.ts`)
  whether a vertical drag swipes or scrolls, from a `ScrollRoom` that `useCardScroll` keeps from the ScrollView's
  `onScroll`, `onContentSizeChange`, and `onLayout`.
  Revealing replaces Continue with the taller grade row (`apps/mobile/src/lesson/lesson-card.tsx`),
  so the card's viewport shrinks.
  Find which value goes stale or wrong after that shrink, for instance content held at the old height
  while the viewport drops, or a sub-pixel difference the `- 1` tolerance misses; fix it where it goes wrong.
  Record the cause in a WHY comment where the fix sits.
  Constraints: keep `dragOwner`'s invariant: a scroll never grades, and at an edge or on a card that fits a drag swipes.
  Touch only `apps/mobile/src/lesson/`, plus the README.
  Done when: a test in `apps/mobile/src/lesson/swipe-grades.test.ts` (or a component test beside the card) reproduces
  the shrink and fails before the fix; `bun nx run @koloda/mobile:test` and `:typecheck` pass;
  the README's §Device checks swipe check names a short card swiped up after reveal.
  Commit: Grade Easy with a swipe up on a card that fits
  Body: `Escapes: 8bf34968`
  Depends on: none

- [ ] 2. Give the mobile tabs icons
  Goal: each tab in `apps/mobile/src/app/(tabs)/_layout.tsx` shows an icon, chosen in question 3 (finding 2).
  Read the installed `expo-router` NativeTabs icon API in
  `node_modules/expo-router/build/native-tabs/common/elements.d.ts` (`md`, `drawable`, `src`, `VectorIcon`).
  Prefer a way that needs no new package; if one is needed, follow `agents/DEPENDENCIES.md` and ask first.
  Set the icon's colors to match the labels' (`colors.muted`, `colors.text`) if the API allows.
  Constraints: Android first; leave iOS fields unset unless the same prop covers both.
  A native package means a fresh `build-android`; say so in the commit body.
  Done when: `bun nx run @koloda/mobile:typecheck` and `:test` pass; the README's tabs check says each tab shows
  its icon and the unselected ones are not blank.
  Commit: Give the mobile tabs icons
  Body: `Escapes: c8bdcaa1`
  Depends on: none

- [ ] 3. Match the status bar to the color scheme
  Goal: the status bar's icons are dark on light screens and light on dark ones, following the app's resolved scheme,
  including Settings → Interface's Light and Dark against the system (finding 3).
  Find where the app resolves its scheme (`apps/mobile/src/colors.ts`, the root layout in `apps/mobile/src/app/`)
  and set the status bar style there.
  `expo-status-bar` is in `node_modules` but not in `apps/mobile/package.json`; adding it as a direct dependency
  follows `agents/DEPENDENCIES.md`.
  Read its installed types for how it behaves under Android edge-to-edge.
  Constraints: one place sets it, for the whole app.
  Done when: typecheck and tests pass; the README's Settings → Interface scheme check names the status bar.
  Commit: Match the mobile status bar to the color scheme
  Body: `Escapes: 70337c8c`
  Depends on: none

- [ ] 4. Reorder template fields by drag
  Goal: a template field dragged by its handle moves the other fields aside, and the drop keeps the new order;
  a layout row does the same (finding 4).
  Runs only if question 2 finds a hand drag fails too; otherwise this item is dropped.
  The drag is `apps/mobile/src/components/draggable-row.tsx` with `sortable-moves.ts` and `sortable-list.tsx`,
  used by `template-editor.tsx`.
  `layouts` fills from each row's `onLayout`; check whether it holds every row's place in the list's coordinates
  when the drag reads it, since `dropIndex` and `rowShift` depend on it.
  Constraints: keep the lift delay and the quick-drag-scrolls behavior in the README's drag check.
  Done when: a test in `sortable-moves.test.ts` or `template-editor.test.tsx` covers the cause and fails before the fix;
  typecheck and tests pass.
  Commit: Reorder template fields by drag on mobile
  Body: `Escapes: 367919b4`
  Depends on: question 2

- [ ] 5. Drop the leave-lesson dialog's empty message
  Goal: the leave-lesson dialog has no empty message area (finding 5), per question 1.
  `apps/mobile/src/lesson/use-leave-confirmation.ts` passes `undefined` as the message to `Alert.alert`.
  A new message adds `mobile.lesson.leave.message` to both catalogs per `agents/I18N.md`.
  Constraints: keep the buttons, their order, and the cancel-on-dismiss behavior.
  Done when: `apps/mobile/src/lesson/lesson-screen.test.tsx` asserts the alert's message;
  `bun run check:i18n`, typecheck, and tests pass.
  Commit: Fill the leave-lesson dialog's message on mobile
  Body: `Escapes: 4f6770b7`
  Depends on: question 1

- [ ] 6. Show the learning settings error when Save fails
  Goal: a Save in Settings → Learning that fails validation scrolls to the first error,
  so it is on screen (finding 6).
  `apps/mobile/src/components/settings-learning.tsx` groups errors by section and renders each under its section
  in a `ScrollView`; it does not scroll.
  Constraints: no change to what is validated or saved.
  Done when: `settings-learning.test.tsx` covers the scroll to an error below the fold; typecheck and tests pass.
  Commit: Scroll to the learning settings error on mobile
  Body: `Escapes: da160dfc`
  Depends on: none

- [ ] 7. Keep the title when the new AI profile's provider changes
  Goal: choosing another provider while adding an AI profile keeps the typed title (finding 7).
  `changeProvider` in `apps/mobile/src/components/add-ai-profile.tsx` replaces every value with the next provider's
  `getAddDefaultValues`.
  Keep the title; the other fields still reset, since each provider has its own.
  Constraints: mobile only; `libs/settings-react` stays as it is.
  Done when: `add-ai-profile.test.tsx` types a title, changes the provider, and sees the title kept;
  typecheck and tests pass.
  Commit: Keep the title when a new AI profile's provider changes
  Body: `Escapes: 3e1be8cc`
  Depends on: none

- [ ] 8. Break the require cycle in the assistant engine
  Goal: `libs/assistant/src/lib/conversation-runtime.ts` no longer imports from `assistant-engine.ts` (finding 8).
  It imports `AssistantDuplicateRunError` and `AssistantEngineClosedError`, while `assistant-engine.ts` imports
  `createConversationRuntime` from it.
  Move the two errors to a module both import, and keep the package's public exports the same.
  Constraints: no behavior change; update `libs/assistant/README.md` only if it names the files.
  Done when: `bun nx run @koloda/assistant:test` and `:typecheck` pass;
  `rg 'from "./assistant-engine"' libs/assistant/src/lib/conversation-runtime.ts` finds nothing;
  `bun run check:workspace-deps` passes.
  Commit: Break the assistant engine's require cycle
  Body: `Escapes: 5902ce1c`
  Depends on: none

## Outcome

<what shipped>

Spec: <comma-separated paths under docs/specs/, or none — reason>
Review: <findings by tier with the rule each cites, none, or not run>
Change rounds: <N>

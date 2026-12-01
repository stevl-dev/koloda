# Mobile emulator fixes

Status: done
Guides: agents/TASKS.md, agents/IMPLEMENTATION-PLAN.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/DEPENDENCIES.md, agents/MARKDOWN.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/specs/LESSONS.md, libs/assistant/README.md
Flow: local

## Intent

Fix the bugs the 2026-12-01 Android emulator run found, recorded in `apps/mobile/README.md` (§Findings) at `98bd0a3f`.
That run used a debug build at `73f5ff99` on API 36, x86_64, with no desktop, sync server, or AI key.

Done when, on the phone:

- A swipe up grades Easy on a revealed card that fits the screen, as left, down, and right already grade.
- Every tab in the tab bar shows the desktop app's icon for its place, so the four unselected tabs are no longer blank.
- The status bar's icons are dark on a light screen and light on a dark one, following the app's color scheme.
- Saving Settings → Learning with an invalid limit shows its error on screen, not below the fold.
- Choosing another provider while adding an AI profile keeps the typed title.
- Metro no longer warns of a require cycle between `assistant-engine.ts` and `conversation-runtime.ts`.

The device checks that confirm these run outside this task, with the rest (`tasks/DEFERRED.md`, `apps/mobile`).

## Scope

In: findings 1 to 3 and 6 to 8 below, each with its device check in `apps/mobile/README.md` (§Device checks)
and a unit test where the cause is in JS logic.

Out:

- Finding 4, reordering template rows by drag; the human takes it later (question 2).
- Finding 5, the leave-lesson dialog's empty message area; the human takes it later (question 1).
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

- [x] 1. What does the leave-lesson dialog say under its title (finding 5)? — out of this task; the human takes it later.
  Desktop's dialog has no title or message, only "Continue studying" and "Close"
  (`libs/srs-react/src/lib/lessons/lesson-termination.tsx`).
  React Native's `Alert` on Android always passes a message, `''` when none is given, and `AlertFragment` sets it,
  so the area shows whenever the message is empty (`react-native/Libraries/Alert/Alert.js`).
  The ways out found: the question as the message with no title, a body line, or an overlay of the app's own.
  The Archive commit adds it to `tasks/DEFERRED.md` as a handoff.
- [x] 2. Does a template field drag by hand reorder the fields (finding 4)? — not reliably; out of this task.
  On 2026-12-01 the human dragged by hand on the emulator: the drag is inconsistent.
  Dragging the first field does not reorder; dragging the second one does.
  A likely cause, found by item 1 and not yet fixed: each row's `onLayout` in
  `apps/mobile/src/components/draggable-row.tsx` copies the shared `layouts` array from JS and sets its own entry.
  Rows lay out in the same JS tick, and a JS read of a shared value returns the old array until the UI thread
  applies the write, so each copy overwrites the others and only the last row's entry survives.
  The fix is likely item 1's: write each row's layout so no write reads another's.
  The human takes it later; the Archive commit adds it to `tasks/DEFERRED.md` as a handoff.
- [x] 3. Which icon does each tab show (finding 2)? — desktop's, as Android vector drawables.
  Lessons `HomeIcon` (desktop's Dashboard, which lists the lessons), Decks `DecksIcon`, Assistant `AiIcon`,
  More `MoreIcon`, Settings `SettingsIcon`, all in `libs/ui/src/lib/icons/`.
  They are DOM SVG components; the native tab bar takes a Material name, a drawable, or an image source,
  so they are converted, with desktop's source kept as the one to edit.

## Plan

- [x] 1. Grade Easy with a swipe up on a card that fits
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
  Notes: the cause was stale JS reads of one shared `ScrollRoom` object.
  In `react-native-reanimated` 4.7.1 (`src/mutables.native.ts`), a JS write is scheduled on the UI thread,
  and a JS read returns the last value JS saw until the UI side marks it dirty.
  `onLayout` and `onContentSizeChange` each copied the object to change one field, so the second undid the first.
  The fix keeps offset, content, and viewport in separate shared values, each written whole.
  No Jest test reproduces it: Jest loads `src/mutables.ts`, whose shared values read back at once.
  The Done when's failing test is replaced by the device check.

- [x] 2. Give the mobile tabs desktop's icons
  Goal: each tab in `apps/mobile/src/app/(tabs)/_layout.tsx` shows desktop's icon for its place, as an Android vector
  drawable, colored like its label (finding 2, question 3).
  The icons are `HomeIcon` (Lessons), `DecksIcon` (Decks), `AiIcon` (Assistant), `MoreIcon` (More), and
  `SettingsIcon` (Settings) in `libs/ui/src/lib/icons/`.
  Each is the 24px stroked shell in `icon.tsx` (no fill, `currentColor` stroke, width 1.5) around one or two `<path>`s
  with round caps and joins.
  - A generator turns each into a `<vector>` drawable: 24dp, viewport 24, one `<path>` per SVG path with
    `strokeColor`, `strokeWidth`, `strokeLineCap`, and `strokeLineJoin`, and no fill.
    Its output is committed under `apps/mobile/assets/`, named `tab_<place>.xml`.
  - A test regenerates them and fails when the committed files differ, so an edit to a desktop icon cannot drift.
  - `android/` is generated by prebuild and not committed, so a local Expo config plugin copies the drawables into
    `android/app/src/main/res/drawable/` on prebuild; `app.json` registers it beside `expo-router`.
  - The tabs use `NativeTabs.Trigger.Icon`'s `drawable` prop, and `iconColor` set from `colors.muted` and `colors.text`.
  Read the installed APIs before relying on them: `NativeTabs` in
  `node_modules/expo-router/build/native-tabs/` (whether `iconColor` tints a drawable on Android),
  and the config-plugin helpers in the installed `expo/config-plugins` (`withDangerousMod` or a better fit).
  Constraints: `tools/workspace-deps/layers.ts` puts `@koloda/ui` on the `ui` layer;
  the app must not import it at runtime, so the generator and its test read the icons as dev tooling only.
  Check `bun run check:workspace-deps` accepts where they sit.
  A new package follows `agents/DEPENDENCIES.md` and is asked for first.
  The README's §Platform setup or §Running says how the drawables are regenerated and that prebuild copies them.
  Done when: the drift test passes, and fails after a hand edit to a generated file;
  `bun nx run @koloda/mobile:typecheck` and `:test` pass; `nx run @koloda/mobile:prebuild` puts the five files under
  `android/app/src/main/res/drawable/`; `build-android` succeeds;
  the README's tabs check says each tab shows desktop's icon and the unselected ones are not blank.
  Commit: Give the mobile tabs desktop's icons
  Body: `Escapes: c8bdcaa1`; say the change needs a fresh prebuild and native build.
  Depends on: none
  Notes: no new package.
  On Android, `iconColor` becomes the bottom navigation's `itemIconTintList` (expo-router's `appearance.android.js`,
  react-native-screens' `TabsAppearanceApplicator.kt`), and a drawable loads by resource name (`TabsScreenIcon.kt`).
  The generator reads the icons' TSX with the TypeScript compiler API, so `tools/` needs no JSX setup;
  it sits beside `tools/generate-help-corpus.ts`, the same pattern, with its test in `check:workspace-deps`' run.
  Its output follows `dprint fmt`'s XML layout, so the formatter and the drift test agree.
  `build-android` passed with the drawables copied in.

- [x] 3. Match the status bar to the color scheme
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
  Notes: React Native's own `StatusBar` sets it, so `expo-status-bar` is not added.
  In `react-native` 0.88.1 its Android `setStyle` goes through the window's insets controller
  (`StatusBarModule.kt`), which edge-to-edge keeps.
  It takes the dark flag of the navigation theme the root layout already resolves.
  No unit test: which bar style a host stub received is wiring, and the device check covers the result.

- [x] 4. Show the learning settings error when Save fails
  Goal: a Save in Settings → Learning that fails validation scrolls to the first error,
  so it is on screen (finding 6).
  `apps/mobile/src/components/settings-learning.tsx` groups errors by section and renders each under its section
  in a `ScrollView`; it does not scroll.
  Constraints: no change to what is validated or saved.
  Done when: `settings-learning.test.tsx` covers the scroll to an error below the fold; typecheck and tests pass.
  Commit: Scroll to the learning settings error on mobile
  Body: `Escapes: da160dfc`
  Depends on: none
  Notes: the save measures the topmost error against the scroll content (`measureLayout`) and scrolls just far
  enough to show it above the actions.
  No unit test: `@react-native/jest-preset` stubs `measureLayout` with an empty `jest.fn()`, so Jest never measures;
  a test would assert only what a mock fed it. The device check covers it.

- [x] 5. Keep the title when the new AI profile's provider changes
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

- [x] 6. Break the require cycle in the assistant engine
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

Shipped items 1 to 6; findings 4 and 5 are left as `tasks/DEFERRED.md` handoffs (questions 1 and 2).

- A swipe up grades Easy on a revealed short card: the card's scroll room is three shared values, each written whole.
- The tabs show desktop's icons as Android vector drawables, written by `bun run gen:tab-icons` from
  `libs/ui/src/lib/icons/`, checked for drift by `tools/generate-tab-icons.test.ts`, and copied in on prebuild by
  `apps/mobile/plugins/with-tab-icons.js`.
- The status bar's icons follow the resolved color scheme through React Native's `StatusBar`.
- A failed save in Settings → Learning scrolls to its first error.
- Choosing another provider while adding an AI profile keeps the typed title.
- `@koloda/assistant`'s errors moved to `assistant-errors.ts`, which breaks the engine ↔ runtime require cycle.

After the human asked, the agent checked items 1 to 5 on the Android emulator at `6e5ee806`, and each passed.
Item 6 showed no warning in the device log; Metro's own output was not captured there.

`nx sync:check` reports missing TypeScript references for `apps/mobile` and `apps/design-system` on `main` at
`98bd0a3f` as well; this task did not change them, and Nx-run lib checks needed `--skip-sync` locally.

Spec: none — the fixes restore behavior the specs already state, or change UI chrome only
Review: blocking 1 (CODE-DOCUMENTATION §Strict Commenting Rules), nit 1 (import order in `assistant-engine.ts`)
Change rounds: 0

# Android parts

Status: done
Guides: agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/I18N.md, agents/FUNCTIONAL-SPECIFICATIONS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/specs/INTERFACE-SETTINGS.md
Flow: local

## Intent

Give the Android app Koloda's own look, and keep Android's behavior under it.
This is the first of nine tasks: it builds the shared parts, which every Android screen then shows.
Done when Interface, Decks, a form, and a question show the new parts in Kolibri Dark and Kolibri Light on the
emulator, the human has seen them, and iPhone looks and works as before.

The human holds the design (a brief, the sizes and colors of the parts, and a picture of every screen) outside the
repository, by their choice on 2 Jan 2027. Ask for it before starting a later task of the series.
The tasks after this one, in any order: `android-card-lists`, `android-cards-and-decks`, `android-lessons`,
`android-assistant`, `android-templates`, `android-presets`, `android-settings`, `android-sync`.

## Scope

In:

- The palette's new roles in all six themes.
- A second Jest project for Android, with suites named `*.android.test.tsx`.
- The tab bar, the header, buttons, the toggle, the select, groups, rows, the switch, checks, and the number box.
- One sheet, and questions in it, in place of every system dialog on Android.
- Loading, empty, and failed states in the lists of decks, cards, lessons, conversations, presets, templates, and
  AI profiles.

Out:

- iPhone, desktop, and web.
- The layout of each screen, which the later tasks change.
- The header's menu button and the filter chip: `android-card-lists` is the first to use them, and adds them.

## Rules for iPhone

- A part that changes gets an `.android.tsx` sibling, and the plain file stays iPhone's.
  In `src/app`, a route with `.android.tsx` must also have its plain file, or Expo Router throws.
- Shared logic moves into a hook that both files call, in a commit that changes nothing on either phone.
- Once Android has its own file, the plain file loses its Android branch.
- A new or changed string gets a message id of its own.
- The suites that exist run as iOS and load the plain files. They pass with no edit to what they expect.

## Open questions

- [x] Font — the system's font. No dependency is added (the human, 2 Jan 2027).
- [x] Tab names at a large text size — they stop growing at the size that fits, and holding a tab shows its name large.
- [x] Pressed look — a row takes `popoverOn`, a button its `bottom` color without a shadow, a tab `tabOn` without the
  edge.
- [x] Where the design lives — outside the repository, with no backlog entry.
- [x] The Russian of the new strings — good as it is (the human, 2 Jan 2027).

## Decisions

- The sheet is drawn by the app, in a host at the root of the same window.
  React Native's `Modal` opens a window of its own, and keyboard events come only from the main one
  (`ReactRootView.java`), so a field in it could end up under the keyboard.
  The stack's `formSheet` takes neither the scrim's color nor a handle on Android.
- The host hides the app behind an open sheet from the screen reader, and moves the reader in and back.
- The parts only Android has are in `apps/mobile/src/parts/`, their colors in `src/part-colors.ts`.
- The header is drawn by the app through the stack's `header` option.
  The stack also mounts a screen's header button in its own hidden bar, which shows nothing.
- New deck has its button in the header, as the later forms will.
  It still discards without asking until `android-cards-and-decks`.
- The Lessons tab keeps its own empty state, whose text and link `android-lessons` redraws.
- Icons in the Settings list wait for `android-settings`.

## Progress

- The human has seen Interface, Decks, New deck, and a question from the emulator (API 36) in Kolibri Light and Dark, and
  they look good (2 Jan 2027).
- The review's fixes that show on a screen were checked on the emulator that day, and all six work.
  That check found that TalkBack went to the red Delete of a sheet, not to its question, when a conversation's Delete
  opened it.
  A sheet now asks for the focus once it has slid in, which was checked there too, with motion on and off.
- iOS was not run.
  The iOS test project and the iOS bundle pass.
- Trap: Metro keeps serving a plain file after its `.android.ts` sibling is added, until the files that import it change
  or Metro restarts.

## Outcome

The Android app has Koloda's own look in all six themes, and iPhone keeps its files and the system's parts.

- Android draws its own tab bar, header, buttons, toggle, select, groups, rows, switch, checks, and number box.
- Every question and notice on Android opens in a sheet of the app's, in place of a system dialog.
- The lists of decks, cards, lessons, conversations, presets, templates, and AI profiles have loading, empty, and failed
  states, and one that could not load offers Try again.
- Suites named `*.android.test.tsx` run in a Jest project for Android.

Checks: `bun run check:changed` passed, and so did the phone's bundle for both systems.
Nobody has run the app on an iPhone, and some of Android's parts wait too; the checks are in `tasks/CHECKS.md` and
`apps/mobile/DEVICE-CHECKS.md`.

Left for later, in `tasks/DEFERRED.md`: three settings screens that do not keep a field above the keyboard, and the
chat's input, which is partly under Android's gesture bar.

Spec: docs/specs/AI-PROVIDERS.md, docs/specs/ALGORITHMS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/CARDS.md, docs/specs/DECKS.md, docs/specs/INTERFACE-SETTINGS.md, docs/specs/LESSONS.md, docs/specs/TEMPLATES.md
Review: blocking 6 (the open keyboard left a band as high as the header; a link into a tab that was never opened left no way to its first screen; a sheet moved every screen to another native parent; a field beside a label got half its width; an empty library could not be pulled to refresh; two specs did not say that a list offers Try again), nit 4 (the switch's knob was dark in two dark themes; a screen reader did not return to Back and Delete; iPhone's tab bar kept props for Android; the mobile README still said native tabs), all fixed; out of scope 1 (the Learning, Assistant, and Sync settings do not keep a field above the keyboard)
Change rounds: 2

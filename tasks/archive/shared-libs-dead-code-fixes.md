# Shared libraries, dead code, and package map fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/BACKWARDS-COMPATIBILITY.md, agents/TESTING.md, agents/CSS.md, agents/MARKDOWN.md, agents/VERIFY.md
Flow: local

## Intent

Settle the open findings about the shared libraries, dead code, and package maps from the audit round of 15-21 Dec 2026.

- The findings come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 12.
  ONB-6 and LSET-10 were audited at `5137e7bb`, the rest at `51e2765a`.
- Triage read the cited code again at `037afdb8`, where this task branches.
  All of them hold, except one of the 13 symbols of DEAD-3.
- FOUND-1 was found during triage, by a new search for exports that nothing outside their package uses.
- No app, test, or type check ran.
- Line numbers below are at `037afdb8`.
- FOUND-2 came last: the review of items 1 to 8 ran the search of FOUND-1 again and found it.
  The human added it as item 11 (2026-12-27).

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.
Nothing here changes what a user sees.

Done when:

- the deck-move test fails if the move stops reading the deck fresh, and the rules for reading an image file are tested;
- a main nav link to a route that does not exist fails the type check;
- the listed exports, props, and config line are gone;
- the package READMEs name the phone where it is a consumer, and their maps list the modules that exist.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- modules that a DOM-free entry exports whole with `export *`, such as those of `@koloda/srs-react/lesson-state`,
  beyond the symbols named below;
- the backlog items that touch these packages.

### Should-fix

- UIL-2. Risk, Should-fix: the deck-move test does not check the fresh read that the move relies on.
  Decision: fixed by item 1.
  - `libs/app-react/src/lib/hooks/use-move-deck.ts:20` reads the deck with `staleTime: 0`, so a move never writes back
    a title or preset that another device just changed.
  - `use-move-deck.test.tsx:36` claims to check it, but starts with an empty cache, and its client (`:21`) has the
    default stale time of 0. Without `staleTime: 0`, or with a read from the cache, it would still pass.
  - The apps' client keeps data fresh for a minute (`libs/app-react/src/lib/app-providers.tsx:67`).
- GCE-3. Improvement, Should-fix: package READMEs do not name the phone as a consumer.
  Decision: fixed by item 8.
  - `apps/mobile/src` imports `@koloda/settings-react` (`ai-settings`, `interface-settings`, `learning-settings`,
    `sync-status`), `@koloda/srs-react` (`algorithms`, `cards`, `decks`, `lesson-state`, `templates`),
    `@koloda/ui/form-state`, and `@koloda/ai-react` (`activity`, `profiles`).
  - "Where it sits" names no phone in the READMEs of `settings-react`, `srs-react`, `ui`, and `ai-react`.
    `libs/core-react/README.md` says how web and desktop implement `Queries`, but not how the phone does.
  - Each entry file says that it must stay DOM-free, but of these READMEs only two say it, each for some entries.

### Later

- UIL-3. Improvement, Later: package maps lag the code.
  Decision: fixed by item 8.
  - `libs/core-react/README.md` leaves out `card-files.ts`, `image-files.ts`, `onboarding.ts`, and `motionSettingAtom`.
    It says that the package depends on `@koloda/srs` "mostly for types", but `card-files.ts:3` and `image-files.ts:3`
    take the media sniffing and size caps from it at runtime.
  - `libs/app/README.md` leaves out `learned-today-progress.ts`, which `srs-react` and the phone use.
  - `libs/app-react/README.md` leaves statistics out of the routes, and `hooks/use-move-deck.ts` out of the map.
  - `libs/ui/README.md` leaves out the `@koloda/ui/form-state` entry.
- ONB-6. Improvement, Later: core-react's map does not list the onboarding atom.
  Decision: fixed by item 8. It repeats part of UIL-3.
- LSET-10. Improvement, Later: the `settings-react` README map lags the learning form.
  Decision: fixed by item 8.
  - The Learning bullet lists "defaults, limits, and day-boundary form".
    It leaves out learn-ahead, typed answers, `learning-form.ts`, and the `learning-settings` entry.
- UIL-5. Improvement, Later: three exports have no consumer.
  Decision: fixed by item 6 for the third; the first two do not hold.
  - `ButtonProps` (`libs/ui/src/index.ts:75`) and `FormTextField` (`:88`) are named only inside `libs/ui`.
    Item 6 showed that the types of five `srs-react` components refer to them, so the type check fails without the
    exports (TS2883). A comment above each already said so, which the audit and the triage missed.
  - The third, `ObjectPropertiesMapping`, is part of DEAD-1.
- DEAD-1. Improvement, Later: `mapObjectProperties`, `mapObjectPropertiesReverse`, and `ObjectPropertiesMapping` have no
  production caller.
  Decision: fixed by item 6.
  - They are defined in `libs/app/src/lib/utility.ts:82-91` and exported at `libs/app/src/index.ts:86`, `:87`, `:90`.
    `git grep -w` over `libs`, `apps`, and `tools` finds only those files and `utility.test.ts`.
- DEAD-2. Improvement, Later: `SEED_TEMPLATE_REVEAL_LAYOUT_ID` has no reader.
  Decision: fixed by item 6.
  - `libs/app/src/lib/seed-ids.ts:11`, exported at `libs/app/src/index.ts:58`, is found nowhere else in `libs`, `apps`,
    `tools`, or `crates`.
- DEAD-3. Improvement, Later: 13 symbols are exported from a package entry though only their own file uses them.
  Decision: fixed by item 6 for 12 of them; the thirteenth no longer holds.
  - Listed by name in an entry: `MessageFileRef` (`libs/ai/src/index.ts:11`), `MentionTextPart` (`:16`),
    `AssistantHostSignals` (`libs/assistant-react/src/engine.ts:9`), `getEntry` (`libs/db-sqlite/src/index.ts:20`),
    and in `libs/srs/src/index.ts` `getEntryContentSchema` (`:75`), `DeckTreeNode` (`:111`), `CodeToken` (`:139`),
    `PlainTextPart` (`:141`), and `StatisticsReview` (`:208`).
  - Exported through `export *`: `AIToolCallDetail` (`libs/ai-react/src/lib/ai-tool-activity-text.ts:20`),
    `WireError` (`libs/native-host/src/lib/wire.ts:16`), and `SyncStatusLines`
    (`libs/settings-react/src/lib/sync/sync-messages.ts:17`).
  - `getEntry`, `getEntryContentSchema`, `StatisticsReview`, and `WireError` are also used by a test beside them.
  - `SavedSettingsValues` is no longer in an entry, and a second file of its package uses it.
- FOUND-1. Improvement, Later: 16 more exports have no user outside their package.
  Decision: fixed by item 6, per question 1.
  - The search matched every name in the package entries as a word over `libs`, `apps`, and `tools`.
    It left out the names that a test in another package uses.
  - Only their own file uses `SyncHold` (`libs/app/src/index.ts:100`), `LessonTemplateLayout`
    (`libs/srs/src/index.ts:132`), and `MockCompletionResponse` (`libs/e2e/src/index.ts:67`).
    The same holds for three exported through `export *`: `FilterProfileModelsForPickerOptions`
    (`libs/ai-react/src/lib/filter-profile-models.ts:3`), and in `libs/settings-react/src/lib`
    `SyncProblems` (`sync/sync-messages.ts:65`) and `TimestampFormatOptions`
    (`interface-controls/use-timestamp-format.ts:38`).
  - Only their own package uses `SettingsRowValue` (`libs/ai/src/index.ts:37`), `RunController`
    (`libs/assistant-react/src/engine.ts:6`), `ATTACHABLE_FILE_TYPES` (`:19`), `InputStates` (`:28`),
    `collapsedDecksAtom` (`libs/srs-react/src/index.ts:8`), `OverlayFrameFooter` (`libs/ui/src/index.ts:98`), and in
    `libs/srs/src/index.ts` `createFSRSScheduler` (`:20`), `updateCardProgressSchema` (`:61`), `highlightCodeToHtml`
    (`:138`), and `insertReviewSchema` (`:148`).
- FOUND-2. Improvement, Later: three more exports have no user outside their own file.
  Decision: fixed by item 11.
  - They are `AiSettingsSavedEvent` (`libs/native-ipc/src/index.ts:121`), `HostDataIpc` (`:141`), and
    `CreateConversationPersistenceHostOptions` (`libs/assistant/src/lib/conversation-persistence-host.ts:17`).
    The search of FOUND-1 missed them.
- DEAD-4. Improvement, Later: the mobile Lingui config repeats the root's locales.
  Decision: fixed by item 7.
  - `apps/mobile/lingui.config.ts:8` sets the list that the spread root config already carries (`lingui.config.ts:5`).
- UIL-4. Improvement, Later: the charts take size props that no caller passes.
  Decision: fixed by item 4.
  - They are `height` in `bar-chart.tsx:21` and `stacked-bar-chart.tsx:22`, and `cellSize` in `calendar-heatmap.tsx:22`,
    all under `libs/ui/src/lib/primitives/charts/`.
  - Since the audit, `calendar-heatmap.test.tsx:29` passes `cellSize`, but no product code does.
- UIL-6. Improvement, Later: the number field's selection color bypasses the tokens, with no comment that says why.
  Decision: fixed by item 5.
  - `libs/ui/src/lib/primitives/form/number-field.tsx:62` uses `selection:bg-[color:Highlight]`.
    `agents/CSS.md` (§Color and design tokens) allows only token classes.
  - The input's own text is transparent under the animated number, so a selection needs a background to show.
- UIL-7. Improvement, Later: the main nav's route paths are unchecked strings.
  Decision: fixed by item 3.
  - `libs/app-react/src/lib/components/app.tsx:27-36` lists them as plain strings, and `LayoutNavLink` takes
    `to: string` (`libs/ui/src/lib/layout/nav.tsx:49`). A renamed route still compiles.
- UIL-8. Improvement, Later: `readImageFile` has no test of its own.
  Decision: fixed by item 2.
  - `libs/core-react/src/lib/image-files.ts:7-22` checks the size before it reads the file, gives a bytes error its own
    code, and turns a failed decode into `validation.attachments.format`. No test names these rules.
  - `card-files.test.ts:4` mocks the module. This package's test files share one module registry
    (`libs/core-react/vitest.config.mjs`, `isolate: false`), so a new test file beside that mock could get the mock.
- UIL-9. Improvement, Later: the media-icons test checks only that the icons render.
  Decision: fixed by item 2.
  - `libs/ui/src/lib/icons/media-icons.test.tsx` checks the SVG attributes, and that the three icons differ.
    `agents/TESTING.md` (§Banned patterns) bans such tests.

### Resolved deferred entries

None.

## Open questions

- [x] 1. FOUND-1: does item 6 also drop these 16 exports? — Yes (human, 2026-12-27).
  It is the same edit in the same entry files, and the next audit would report them again.

## Plan

- [x] 1. Test that a deck move reads the deck fresh (UIL-2)
  Goal: the first case of `use-move-deck.test.tsx` starts with an older copy of the deck in the cache, on a client with
  the apps' stale time. The read returns newer values, and the saved move carries those.
  Constraints: the hook does not change, and the two failure cases stay as they are.
  Done when: the case fails with `staleTime: 0` taken out of the hook, and passes with it;
  `bun run check:changed` passes.
  Commit: Test that a deck move reads the deck fresh
  Depends on: none

- [x] 2. Test the rules for reading an image file (UIL-8, UIL-9)
  Goal: a table test in `libs/core-react/src/lib/image-files.test.ts` covers an oversized file whose bytes are never
  read, a file that is not an image, and a failed decode, each with its error code.
  It stubs only `createImageBitmap`, which Node does not have.
  - `card-files.test.ts` drops its module mock and stubs the same global, so the two files can share a registry.
    Its text file on an images-only host is then refused by the real check, and the case says so.
  - `libs/ui/src/lib/icons/media-icons.test.tsx` is deleted.
  Constraints: tests only.
  Done when: each case fails with its check taken out of `readImageFile`; `bun run check:changed` passes.
  Commit: Test the rules for reading an image file
  Depends on: none

- [x] 3. Check the main nav's routes against the router (UIL-7)
  Goal: `appMenu` and `secondaryMenu` in `app.tsx` accept only paths of the registered router.
  Constraints: `LayoutNavLink` in `@koloda/ui` keeps `to: string`, since that package defines no routes.
  Done when: a misspelled path in either menu fails the type check, tried by hand and reverted;
  `bun run check:changed` passes.
  Commit: Check the main nav's routes against the router
  Depends on: none

- [x] 4. Drop the chart size props (UIL-4)
  Goal: the three charts take their sizes from constants in their own files, with today's values.
  Constraints: the calendar's test tells rows and columns by the order of the drawn positions, not by a cell size.
  It must still fail when the rows do not start on Monday.
  Done when: `git grep cellSize` finds no prop; `bun run check:changed` passes.
  Commit: Drop the chart size props that no caller passes
  Depends on: none

- [x] 5. Say why the number field's selection uses a system color (UIL-6)
  Goal: a `WHY` comment on the `input` layer says that its text is transparent under the animated number, so the
  selection takes the system's highlight color to stay visible.
  Constraints: comment only.
  Done when: `bun run check:changed` passes.
  Commit: Say why the number field's selection uses a system color
  Depends on: none

- [x] 6. Drop the exports that nothing uses (UIL-5, DEAD-1, DEAD-2, DEAD-3, and FOUND-1 per question 1)
  Goal: the symbols of DEAD-1 and DEAD-2 are deleted, with the test of the two mapping functions.
  The other symbols leave their package entry, and lose `export` where no other file uses them.
  - Where the entry exports the whole module, only the `export` keyword goes.
  - `WireError` loses its `export` too; its test then matches the error by name.
  Constraints: no behavior changes. A symbol that the type check needs exported, because another package's inferred type
  names it (TS2883), stays in the entry and is noted here: `ButtonProps` and `FormTextField`.
  Done when: the search of FOUND-1, run again, finds none of the listed symbols;
  `bun run check:dead-code` and `bun run check:changed` pass.
  Commit: Drop the package exports that nothing uses
  Depends on: none

- [x] 7. Take the phone's locales from the root Lingui config (DEAD-4)
  Goal: `apps/mobile/lingui.config.ts` no longer sets `locales`.
  Constraints: the catalogs do not change.
  Done when: `bun run check:i18n` and `bun run check:changed` pass.
  Commit: Take the phone's locales from the root Lingui config
  Depends on: none

- [x] 8. Bring the package READMEs up to date (GCE-3, UIL-3, ONB-6, LSET-10)
  Goal: the READMEs of `settings-react`, `srs-react`, `ui`, and `ai-react` name `apps/mobile` as a consumer, with the
  entries it imports and the rule that these stay DOM-free.
  - `core-react` says how the phone implements `Queries`, lists the missing modules and atom, and names what it takes
    from `@koloda/srs` at runtime.
  - `app`, `app-react`, and the Learning bullet of `settings-react` list what UIL-3 and LSET-10 name.
  Constraints: READMEs only, one line per module, and no list of every export.
  Done when: `bun run check:docs` passes.
  Commit: Name the phone and the missing modules in the package READMEs
  Depends on: 6

Items 9 to 11 settle the review of `origin/main..7dd35461`, run in a fresh session on 2026-12-27.
It raised two nits and named FOUND-2; the human asked for all three to be fixed.
That ask is one change round.

- [x] 9. Move the elapsed-time hook out of the component file
  Goal: settle a nit against item 8, whose README rule says that nothing a DOM-free entry loads may import a component.
  `@koloda/ai-react/activity` took `useElapsedSeconds` from `ai-chat-elapsed-time.tsx`, which also defines two
  components that render `<span>` elements.
  The hook moves to `libs/ai-react/src/lib/use-elapsed-seconds.ts`, and its three users import it from there.
  Constraints: the hook and the README rule stay as they are.
  Done when: no file that `activity` loads defines a component; `bun run check:changed` passes.
  Commit: Move the elapsed-time hook out of the component file
  Depends on: 8

- [x] 10. List all that core-react takes at runtime
  Goal: settle a nit against item 8. The sentence on runtime imports in `libs/core-react/README.md` reads as the full
  list, but leaves out `AppError` (`card-files.ts:1`, `image-files.ts:1`) and the interface defaults (`atoms.ts:2`).
  Constraints: that README only.
  Done when: `bun run check:docs` passes.
  Commit: List all that core-react takes at runtime
  Depends on: 8

- [x] 11. Drop three more exports that nothing uses (FOUND-2)
  Goal: the three types of FOUND-2 lose `export`.
  Constraints: no behavior changes. `apps/electron/IPC.md` and `libs/native-ipc/README.md` go on naming the types.
  Done when: `bun run check:dead-code` and `bun run check:changed` pass.
  Commit: Drop three more exports that nothing uses
  Depends on: none

No item fixes a bug that a user can meet, so no commit carries an `Escapes:` line.

## Outcome

All findings of the audit's area are settled, and so are the two found along the way.
Two of them held only in part: `ButtonProps` and `FormTextField` (UIL-5) must stay exported for the type check, and
`SavedSettingsValues` (DEAD-3) was no longer in an entry.

- The deck-move test starts with an older copy of the deck in the cache, on a client with the apps' stale time.
- `readImageFile` has a test for its size cap, its byte check, and a failed decode, and the card file test uses the
  real function. The media-icons test is gone.
- The main nav takes only paths of the registered router.
- The three charts have no size props, and the number field says why its selection uses a system color.
- Four unused symbols are deleted, and 31 more are no longer exported from their package.
- The phone's Lingui config takes its locales from the root config.
- The READMEs name the phone as a consumer, with the entries it imports and the rule that these stay DOM-free, and
  their maps list the modules they left out.
  `useElapsedSeconds` has a file of its own, so `@koloda/ai-react/activity` loads no component.

Checks: in a scratch copy, the review broke the rules that the new tests guard.
The deck-move test failed without `staleTime: 0` and with a read from the cache.
Each check taken out of `readImageFile` failed its own case.
The calendar's test failed with the rows in the order of the days, and with weeks from Sunday.
A misspelled path in either menu failed the type check.
Of the symbols listed above, only `ButtonProps` and `FormTextField` are still exported without a user outside their
package.
`bun run check:changed` passed on the tip before Archive.
Nothing here changes what a user sees, so no check by hand is left.

Spec: none — no user-visible behavior changed
Review: nit 2 (item 8 Goal, item 8 Goal); both fixed
Change rounds: 1

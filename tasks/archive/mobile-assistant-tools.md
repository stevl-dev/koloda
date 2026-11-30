# Mobile assistant tools

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/ASSISTANT-MAP.md, agents/ADD-ASSISTANT-TOOL.md, libs/ai/README.md, libs/ai-react/README.md, libs/assistant-react/README.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/decisions/CACHE-REFRESH.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md
Flow: local

## Intent

Let the assistant on the phone use its tools: read the user's data, add a deck, propose cards, and change settings.
This picks up the tools part of the `tasks/DEFERRED.md` handoff "bring the rest of the assistant to the phone",
read at `c1d9b0cc`.
The rest of that handoff stays deferred: attachments, mentions, app links, revert, clone, unread and working
indicators, the recovery screen, and assistant settings.

Done when the app does the following.
The device checks that confirm it run outside this task.

- A run on the phone offers the model every tool in `docs/specs/ASSISTANT-DATA-ACCESS.md` (§Tools).
- Each tool call shows as an activity row on its reply, with its label, summary, and status, as §Visibility says.
  Expanding a row shows the protocol id, the input, and the output or error.
- `get_app_info` says the user is in the mobile app and gives its sync state.
- A deck that `add_deck` creates shows in the Decks tab without a reload.
- Proposed cards show on the reply for review; the user selects some and adds them to the write-target deck,
  as `docs/specs/ASSISTANT-CARD-GENERATION.md` says.
- A settings change shows at once in the open app, and its row offers Undo,
  as `docs/specs/ASSISTANT-SETTINGS-CHANGES.md` says.
- Each spec this touches says what mobile does and what it leaves out.

Once the phone sends tools, a model that cannot call tools fails its run, as on desktop
(`docs/specs/ASSISTANT-DATA-ACCESS.md` §Models That Cannot Call Tools).
Today the phone strips the tools, so such a model chats.

What the code holds at `c1d9b0cc`:

- `apps/mobile/src/host/ai-runtime.ts` drops `tools` from every chat request and binds no executor.
- `createAssistantToolExecutor` in `libs/ai/src/lib/assistant-tool-executor.ts` takes an `AssistantToolDataSource`.
  Web binds it in `apps/web/src/app/ai-runtime.ts`, desktop in `apps/electron/src/ai-ipc.ts` (`createChatToolExecutor`).
- The mobile façade has every read and write the data source needs but `get_card_counts`.
  Desktop's is `get_card_counts` in `apps/electron/src-rust/src/lib.rs:239`.
- `AssistantToolAppInfo` in `libs/ai/src/lib/assistant-tools.ts:223` knows only `desktop` and `web`.
  The `get_app_info` description names only the desktop app and the web demo.
- The tool labels and summaries are private functions of `libs/ai-react/src/lib/ai-tool-activity.tsx`
  (`toolCallLabel`, `toolCallSummaries`, `formatToolPayload`), a DOM module that imports `@koloda/ui`.
  Their messages are in the `libs/ai-react` catalog, which the mobile catalogs merge.
- The shared engine host already refreshes decks after `add_deck` (`runs/use-assistant-engine-host.ts`), and mobile
  mounts it in `apps/mobile/src/components/assistant-hosts.tsx`.
- A saved settings change reaches the open app through `registerSettingsChangeHandler`
  (`libs/assistant-react/src/lib/runs/settings-change-notification.ts`).
  Desktop and web register `showSavedSettings` from `libs/app-react/src/lib/hooks/use-assistant-settings-changes.ts`.
  The engine entry `@koloda/assistant-react/engine` exports neither.
- Adding proposed cards lives in `ui/use-assistant-cards-table.tsx`, and Undo in `ui/settings-change-undo.tsx`.
  Both are DOM modules; `undoSettingsChange` in the latter is pure.
- `apps/mobile/src/components/assistant-chat.tsx` renders a reply's text and status, with no activity.

## Scope

In:

- A mobile tool binder over the façade, with `get_card_counts` copied from the desktop addon and listed in
  `apps/mobile/README.md` (§Copies).
- A `mobile` kind for `get_app_info`, with the phone's sync state, and the tool's description naming the phone.
- DOM-free tool labels and summaries in `@koloda/ai-react`, shared by desktop, web, and mobile.
- Activity rows on the phone's replies, expandable, with elapsed time.
- The card review on the phone: select, select all, add, and per-card status.
- Showing a settings change in the open phone app, and Undo on its row.
- DOM-free cores, exported from `@koloda/assistant-react/engine`, for what the phone shares with desktop:
  adding proposed cards, Undo, and registering the settings-change handler.
  Desktop and web behave the same as before.
- The Russian strings for each new message.
- Updating `docs/specs/ASSISTANT-DATA-ACCESS.md`, `docs/specs/ASSISTANT-CARD-GENERATION.md`,
  `docs/specs/ASSISTANT-SETTINGS-CHANGES.md`, `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App), and
  `apps/mobile/README.md` (§Device checks) with each change.
- At Archive:
  - Narrow the handoff "bring the rest of the assistant to the phone" in `tasks/DEFERRED.md` to what remains.
  - Widen the handoff "build the mobile app at the tip and run the device checks" to the checks this task adds.
    Add the first tool call under Hermes to it.
  - Widen the handoff on sharing the Rust host code to `get_card_counts`.

Out:

- Attachments, mentions, and `koloda:` app links; a link in a reply still shows as its text.
- Revert, copy, message times, clone, unread and working indicators, the recovery screen, and assistant settings.
- A phone-specific help corpus or app map (question 3).
- Syncing conversations; they stay device-local.
- iOS.
- Any device check, including a first tool call under Hermes.

## Open questions

- [x] 1. Does the phone show reasoning rows with the tool rows? — yes, decided 2026-11-30.
  They are the same activity list (`docs/specs/ASSISTANT-MESSAGES.md` §Message Content), and the phone leaves them
  out today only because it shows no activity.
- [x] 2. How does the phone lay out proposed cards? — as a list, decided 2026-11-30.
  Desktop shows a table with one column per template field, which does not fit a phone's width.
  The phone shows a list of cards, each showing its fields as title and text stacked, with a checkbox per card,
  select all above the list, and Add below it.
  Selection, status, and add rules stay as `docs/specs/ASSISTANT-CARD-GENERATION.md` says.
- [x] 3. Does this task teach the model the phone's screens? — no, decided 2026-11-30.
  The help topics and app map describe desktop screens, so asked where a setting is, the model answers with desktop
  places, and its `koloda:` links show as text.
  `get_app_info` says the user is on the phone, and a phone app map is a handoff at Archive.

## Plan

Every item's Done when also includes these passing: `bun run typecheck`, `nx run @koloda/mobile:test`,
`nx run @koloda/mobile:build-android`, `npx expo export --platform android` in `apps/mobile`, and
`bun run check:push`.
An item that changes user-visible mobile behavior updates `apps/mobile/README.md` (§Device checks) to match.
An item that edits a spec regenerates the help corpus (`bun run gen:help`).
No item runs a device check.
A single-file Jest run in `apps/mobile` does not exit on its own; pass `--forceExit`.

Until item 3, the phone's runtime keeps stripping the tools whose UI has not landed, so no run offers a tool the phone
cannot show.
Item 1 lists the stripped names in one place, and items 2 and 3 each remove theirs.

- [x] 1. Run the assistant's tools on mobile
  Goal: the phone's runs offer every tool but `propose_cards` and `change_settings`, and its replies show their
  activity.
  Copy `get_card_counts` from `apps/electron/src-rust/src/lib.rs` into `apps/mobile/src-rust/src/lib.rs`, as the
  other copied calls are; regenerate the bindings (`nx run @koloda/mobile-native:bindings`) and list it in
  `apps/mobile/README.md` (§Copies).
  Bind `createAssistantToolExecutor` in `apps/mobile/src/host/ai-runtime.ts` over the façade, as desktop's
  `createChatToolExecutor` does, and pass it with `onToolEvent` to the generation client.
  `AssistantToolAppInfo` gains `{ app: "mobile"; syncStatus }`; the executor shapes it as desktop's.
  Update the `get_app_info` description and `docs/specs/ASSISTANT-DATA-ACCESS.md` (§Resources) for the phone.
  Move `toolCallLabel`, `toolCallSummaries`, and `formatToolPayload` out of `ai-tool-activity.tsx` into a DOM-free
  module, exported from a DOM-free entry of `@koloda/ai-react`; `AIToolActivity` uses them as before.
  Show the run's activity on each reply in `apps/mobile/src/components/assistant-chat.tsx`, above its text, as
  §Visibility says: label, summary, running, failed, or canceled, elapsed time, collapsed until pressed.
  Reasoning rows show in the same list (question 1).
  The engine entry exports what the rows read from a run, if it does not already.
  Add the messages with their Russian strings.
  Update `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App) and `docs/specs/ASSISTANT-DATA-ACCESS.md` for what
  the phone now does, and the device checks.
  Constraints: `apps/mobile`, `@koloda/mobile-native`, `libs/ai` (app info only), `libs/ai-react` (the move only),
  `libs/assistant-react` (exports only).
  Desktop and web show the same rows as before.
  Done when: façade Rust tests cover `get_card_counts`; `nx run @koloda/mobile:test-rust` passes.
  A host test runs a fake model's tool call through the mobile binder and checks the request carries no
  `propose_cards` or `change_settings`.
  Component tests with a fake `AIRuntime` cover a running, a successful, a failed, and a canceled row, a summary,
  expanding a row, and the Decks list showing a deck `add_deck` created.
  `libs/ai` tests cover the mobile app info; `nx run @koloda/ai-react:test` passes.
  Commit: Run the assistant's tools on mobile
  Depends on: none
  Note: the labels moved to `ai-tool-activity-text.ts`, exported with `useElapsedSeconds` from the DOM-free entry
  `@koloda/ai-react/activity`.
  The phone's replies also show the tool step limit note, since runs can now reach it.
  The web demo's `get_app_info` now says sync is in the desktop and mobile apps.
  `agents/ADD-ASSISTANT-TOOL.md`, `agents/ASSISTANT-MAP.md`, and `libs/ai/README.md` name the mobile binder.

- [x] 2. Review and add proposed cards on mobile
  Goal: the phone's runs offer `propose_cards`, and a reply that proposed cards shows them for review.
  The layout follows question 2.
  A mixed turn renders activity, then the cards, then leftover text, then status
  (`docs/specs/ASSISTANT-MESSAGES.md` §Message Display).
  Selection, per-card status, the add button's rules, and the missing deck or template notice follow
  `docs/specs/ASSISTANT-CARD-GENERATION.md` (§Card Display to §Adding Cards to Deck).
  Split the add logic of `ui/use-assistant-cards-table.tsx` (the mutation, the pending, success, error, and idle
  statuses, and the refresh) from its table, into a DOM-free core exported from the engine entry; desktop and web
  keep the table on it.
  Add the messages with their Russian strings.
  Update `docs/specs/ASSISTANT-CARD-GENERATION.md` with a Mobile App section, `docs/specs/ASSISTANT-CONVERSATIONS.md`
  (§Mobile App), and the device checks.
  Constraints: `apps/mobile`, `libs/assistant-react` (the split and exports); desktop and web behave as before.
  Done when: component tests with a fake `AIRuntime` cover proposed cards showing, all selected at first, deselecting
  and select all, adding with per-card success and error, a failed add returning cards to idle, Add disabled while
  the run streams, and the notice for a deleted deck.
  `nx run @koloda/assistant-react:test` passes.
  Commit: Review and add proposed cards on mobile
  Depends on: 1
  Note: the façade gained `get_deck` and `add_cards`, copied from the desktop addon, and the mobile queries gained
  `getDeckQuery` and `addCardsMutation`, which the shared hooks read.
  The shared hooks are `useAddProposedCards` and `useUnavailableWriteTarget` in `ui/use-proposed-cards.ts`.
  The phone keeps its selection as the cards the user deselected, so cards a retried run proposes start selected.

- [x] 3. Change settings from the assistant on mobile
  Goal: the phone's runs offer `change_settings`, so the runtime strips no tool.
  A saved change shows at once in the open app: learning settings refresh, and interface settings set their atoms,
  as `showSavedSettings` in `libs/app-react` does for desktop.
  Register it through `registerSettingsChangeHandler`, exported from the engine entry, in
  `apps/mobile/src/components/assistant-hosts.tsx`.
  A `change_settings` row offers Undo, and shows its error or that it was undone, as
  `docs/specs/ASSISTANT-SETTINGS-CHANGES.md` (§Undo) says.
  Move `undoSettingsChange` and the undo mutation into a DOM-free core exported from the engine entry;
  `SettingsChangeUndo` keeps its UI on it.
  Add the messages with their Russian strings.
  Update `docs/specs/ASSISTANT-SETTINGS-CHANGES.md` with a Mobile App section, `docs/specs/ASSISTANT-CONVERSATIONS.md`
  (§Mobile App), and the device checks.
  Constraints: `apps/mobile`, `libs/assistant-react` (the split and exports); desktop and web behave as before.
  Done when: component tests with a fake `AIRuntime` cover a learning change refreshing Settings, an interface change
  switching the scheme, Undo restoring the old values, a failed Undo keeping Undo with the error, and an undone row
  surviving a fresh store.
  A host test checks the request now carries every tool name.
  `nx run @koloda/assistant-react:test` passes.
  Commit: Change settings from the assistant on mobile
  Depends on: 1
  Note: `showSavedSettings` moved from `libs/app-react` to `@koloda/settings-react` (its DOM-free
  `interface-settings` entry), with its test, so the phone shows a saved change the way desktop does.
  Undo's logic is `useUndoSettingsChange` in `ui/use-undo-settings-change.ts`; both hosts draw their own button.
  No mobile test covers an undone row after a restart: restoring `undone` belongs to the shared restore tests.

## Outcome

The assistant on the phone uses every tool: it reads decks, cards, lessons, settings, help, and the app's sync state,
adds a deck, proposes cards the user reviews and adds, and changes settings with Undo.
Each reply shows its tool and thinking rows, and the tool step limit note.

What shipped:

- A tool binder over the façade in `apps/mobile/src/host/ai-runtime.ts`, and a `mobile` kind for `get_app_info`.
- The tool labels and summaries in a DOM-free module, `@koloda/ai-react/activity`, shared by every host.
- The façade calls `get_card_counts`, `get_deck`, and `add_cards`, copied from the desktop addon.
- DOM-free cores shared with desktop: `useAddProposedCards`, `useUnavailableWriteTarget`, and `useUndoSettingsChange`
  in `@koloda/assistant-react`, and `showSavedSettings`, moved from `libs/app-react` to `@koloda/settings-react`.
- The phone's activity rows, card list, and Undo, with their Russian strings.

Deviations from the plan:

- Item 1 also shows the tool step limit note, and the web demo's `get_app_info` names both apps with sync.
- Item 2 copied `get_deck` and `add_cards` into the façade, which the plan did not name.
- Item 3 moved `showSavedSettings` to `@koloda/settings-react` instead of copying it into the phone.
- `docs/specs/ASSISTANT-CONVERSATIONS.md` reached the 16 KB help topic limit; one redundant pointer was dropped to fit.
- One self-review commit tagged a comment.

`bun run check:push` passed at `a4996681`; `nx run @koloda/mobile:build-android` and `npx expo export --platform android`
passed after each item.
Not verified on a device: no device check ran, including the first tool call under Hermes.
The Russian strings were written by the agent and have not been read by a native speaker.

Spec: docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md
Review: blocking 1 (CODE-DOCUMENTATION §Strict Commenting Rules)
Change rounds: 0

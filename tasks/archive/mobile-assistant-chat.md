# Mobile assistant chat

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/STORAGE-BUCKETS.md, agents/ASSISTANT-MAP.md, libs/assistant-react/README.md, libs/assistant/README.md, libs/ai-react/README.md, docs/specs/AI-PROVIDERS.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md
Flow: local

## Intent

Let the user chat with the assistant on the phone.
This picks up the `tasks/DEFERRED.md` handoff "chat with the assistant on the phone", which is items 4 to 7 of
`tasks/archive/mobile-ai-chat.md`, read at `648a9fcc`.
Assistant parity comes after this task: tools, attachments, rename, clone, unread, revert, and assistant settings.

Done when the app does the following.
The device checks that confirm it run outside this task.

- The tab bar is Lessons, Decks, Assistant, More, and Settings, and More opens Presets and Templates.
- The Assistant tab lists conversations newest first, starts a new one, opens one, and deletes one after a confirmation.
- The chat sends a prompt, streams the reply with its markdown rendered, stops a run, and offers Retry on a failed run,
  as `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Runs, §Error Handling) says.
- The chat's header picks the conversation's profile, model, and reasoning effort.
  A new conversation starts on the last choice.
- Conversations and the last choice survive a force-quit.
- Each spec this touches says what mobile does and what it leaves out.

What the code holds at `648a9fcc`:

- The phone stores AI profiles, and Settings → AI manages them.
  `apps/mobile/src/host/ai-runtime.ts` implements `AIRuntime` in-process and is set at boot.
  It drops the tool names the shared request always carries.
- No `@ai-sdk/*` provider has run under Hermes yet.
  `mobile-ai-chat` planned a gate for that after its item 3, and it never ran.
- `libs/assistant-react` exports only its root barrel, which pulls in DOM UI from `@koloda/ui`.
  Its `state/`, `runs/`, and `persistence/` folders import no DOM UI.
  The one DOM global they use at load or run time is in `runs/use-assistant-engine-host.ts:81-85`, the
  `pagehide` and `beforeunload` listeners.
  `state/ai-profile-state.ts` keeps the global profile choice in `localStorage`, with each call in a `try`, so on the
  phone the choice is lost without an error.
- `use-assistant-profile-selection.ts` imports `useAIProfiles` and `useAIProfilesModels` from the `@koloda/ai-react`
  root.
  `@koloda/ai-react/profiles` is the DOM-free entry `mobile-ai-chat` added.
- The mobile façade has no conversation calls.
  Desktop's are `get_conversation` to `delete_conversation` in `apps/electron/src-rust/src/lib.rs:547-580`.
- The tabs are Lessons, Decks, Presets, Templates, and Settings, under `apps/mobile/src/app/(tabs)/`.
  The preset and template editors are root routes under `preset/` and `template/`.

Decisions carried from `tasks/archive/mobile-ai-chat.md`, all from 2026-11-29:

- Question 2: an Assistant tab.
  Presets and Templates move to a More tab that lists them.
- Question 3: the conversation list opens, starts, and deletes conversations.
  It lists them newest first, titled by `computeConversationTitle`.
- Question 4: a failed run offers the shared `handleRetry` with the same profile and model.
  Editing the prompt before a retry waits for revert.

## Scope

In:

- A DOM-free entry of `@koloda/assistant-react` for the engine, state, and persistence.
  Desktop and web behave the same as before.
- The More tab, with the Presets and Templates routes moved under it.
- Façade calls for conversations, copied from the desktop addon and listed in `apps/mobile/README.md` (§Copies).
- Mounting the shared engine host on the mobile app shell, restoring conversations, and suspending the engine when
  the app goes to the background (question 2), with the `suspend` command in `@koloda/assistant` it needs.
- The Assistant tab: the conversation list and the chat as the Intent says.
- The profile, model, and reasoning effort picker.
  The global choice is kept in the mobile app's preferences.
- Rendering a reply's markdown with the card renderer in `src/cards`.
- The Russian strings for each new message.
- Updating `docs/specs/ASSISTANT-CONVERSATIONS.md`, `docs/specs/ASSISTANT-CONVERSATION-LIST.md`,
  `docs/specs/AI-PROVIDERS.md`, and `apps/mobile/README.md` (§Device checks) with each change.
- At Archive:
  - Remove the handoff "chat with the assistant on the phone" from `tasks/DEFERRED.md`.
  - Widen the handoff "build the mobile app at the tip and run the device checks" to the checks this task adds.
    Add the first run of the AI packages under Hermes to it, which no gate covers (question 1).
  - Widen the handoff on sharing the Rust host code to the conversation calls this task copies.

Out:

- Tools of any kind, so no data access, card proposals, `add_deck`, or `change_settings`.
- Attachments, mentions, and `koloda:` app links; a link shows as its text.
- Rename, clone, and unread in the conversation list.
- Revert, and retry beyond question 4 of `mobile-ai-chat`.
- Assistant settings (prompt template, temperature); runs use the stored or built-in values.
- Syncing conversations; they stay device-local.
- iOS.
- Any gate or device check, including a first run under Hermes (question 1).

## Open questions

- [x] 1. Does any item wait for a check on the emulator, as `mobile-ai-chat` planned after its item 3? — no,
  decided 2026-11-29.
  Every gate and device check is deferred until the mobile features have shipped.
  The items assume the AI runtime works under Hermes.
  If the first run fails, the fix may touch the chat built on top of it.
- [x] 2. What does sending the app to the background do to the assistant? — it suspends, decided 2026-11-29.
  The engine's shutdown is terminal, and Android usually only pauses a backgrounded app.
  Going to the background interrupts streaming runs and flushes saves, and the engine stays open, so the chat works
  on return.
  `@koloda/assistant` gains a `suspend` command for it.

## Plan

Every item's Done when also includes these passing: `bun run typecheck`, `nx run @koloda/mobile:test`,
`nx run @koloda/mobile:build-android`, and `bun run check:push`.
An item that changes user-visible mobile behavior updates `apps/mobile/README.md` (§Device checks) to match.
No item runs a device check (question 1).
A single-file Jest run in `apps/mobile` does not exit on its own; pass `--forceExit`.

- [x] 1. Export the assistant engine without the DOM
  Goal: add a DOM-free entry to `@koloda/assistant-react`, shaped like `@koloda/srs-react/cards`.
  It exports what a native host needs from `state/`, `runs/`, and `persistence/`:
  the conversation store and actions, the selectors, the run orchestration, the execution port, the persistence host,
  the restore, and the engine host.
  Move the `pagehide` and `beforeunload` listeners out of `runs/use-assistant-engine-host.ts`
  (lines 81-85 at `648a9fcc`) into the DOM side, so the shared hook takes its shutdown trigger from the host.
  Desktop and web keep both listeners, and the WORKAROUND comment moves with them.
  The entry must load without `@koloda/ui`, the `@koloda/ai-react` root, or a DOM global.
  A test imports it with no DOM environment.
  Update `libs/assistant-react/README.md` and `agents/ASSISTANT-MAP.md` for the entry.
  Constraints: `libs/assistant-react`, and the desktop and web call sites of the engine host.
  Desktop and web behave the same as before.
  Done when: `nx run @koloda/assistant-react:test` passes, with the no-DOM import test.
  Commit: Export the assistant engine without the DOM
  Depends on: none
  Note: the entry is `@koloda/assistant-react/engine`; `subscribeToPageUnload` is the DOM side.
  It also exports `useAssistantProfileSelection`, moved here from item 5: it now reads `@koloda/ai-react/profiles`,
  which gained `useAIProfiles`, so item 5 runs on the shared profile cascade.
  No no-DOM import test: loading the root entry, chat UI included, passes under Node too, because the UI touches the
  DOM only when it runs, so the test could not fail.
  The mobile Jest suites load the entry from item 3 on.

- [x] 2. Move Presets and Templates under a More tab
  Goal: the tab bar becomes Lessons, Decks, More, and Settings (`mobile-ai-chat` question 2).
  Item 5 adds Assistant between Decks and More.
  More lists Presets and Templates, which open their current list screens.
  Move their routes from `apps/mobile/src/app/(tabs)/presets` and `(tabs)/templates` under the More tab.
  Every link into them follows, including the links from `preset/[id]`, `template/[id]`, and
  `components/template-editor.tsx`.
  The root routes `preset/` and `template/` stay where they are.
  Add the messages with their Russian strings.
  Update the device checks that open the Presets and Templates tabs to go through More.
  Constraints: `apps/mobile/src/app`, the components that link to these routes.
  Done when: a component test covers More listing both screens and each row opening its list.
  Existing preset and template tests pass on the new routes.
  Commit: Move Presets and Templates under a More tab
  Depends on: none
  Note: the lists are `(tabs)/more/presets` and `(tabs)/more/templates`, titled in the More stack.
  `docs/specs/ALGORITHMS.md`, `docs/specs/TEMPLATES.md`, and `docs/specs/DECKS.md` named the old tabs, so they
  changed too, with the help corpus.

- [x] 3. Persist assistant conversations on mobile
  Goal: copy `get_conversation`, `get_conversations`, `set_conversation`, and `delete_conversation` from
  `apps/electron/src-rust/src/lib.rs` into `apps/mobile/src-rust/src/lib.rs`, as the other copied calls are.
  Regenerate the bindings (`nx run @koloda/mobile-native:bindings`).
  Add them to the mobile queries and to `apps/mobile/README.md` (§Copies).
  Mount the shared engine host on the app shell with item 1's entry, as desktop's `components/app.tsx` does.
  Restore conversations at startup, as desktop does.
  The shutdown trigger is `AppState` leaving `active`.
  It interrupts streaming runs and flushes saves within the shared timeout.
  Read how Android freezes a backgrounded app in `apps/mobile/README.md` (§Findings) first.
  Record anything new you learn there.
  Constraints: `apps/mobile` (`src-rust`, `src/host`, the root layout), `@koloda/mobile-native`.
  Done when: façade Rust tests cover a set, a get, the list, and a delete; `nx run @koloda/mobile:test-rust` passes.
  A host test covers a save, a restore into a fresh store, and the background flush interrupting a streaming run.
  Commit: Persist assistant conversations on mobile
  Depends on: 1
  Note: going to the background suspends instead of shutting down (question 2): `@koloda/assistant` gained a
  `suspend` command, and the shared engine host takes `subscribeShutdown` and `subscribeSuspend`.
  Mobile passes `AppState` reaching `background`, not leaving `active`, so iOS's `inactive` does not stop runs.
  Restore is per conversation as on desktop, when one opens, so nothing restores at startup.
  The shared assistant hooks read `queriesAtom`; boot sets it to the mobile queries (`provideSharedQueries`).
  `apps/mobile/tsconfig.app.json` references `@koloda/assistant-react`, as it does the other shared libs.
  The host test covers the background suspend, through the façade's save.
  Restoring a saved conversation is item 5's opening a conversation, since the engine binds one store per module
  load.

- [x] 4. Bundle the Ollama client on the phone
  Goal: the phone's JS bundle builds again; at `648a9fcc` Metro fails on `node:fs`.
  `ollama`'s package root is its Node build, and `@koloda/ai` and `ai-sdk-ollama`'s default build import it since
  `mobile-ai-chat` item 2.
  `apps/mobile/metro.config.js` resolves `ollama` to `ollama/browser`, its fetch-only build, which `ai-sdk-ollama`'s
  browser build already uses.
  Constraints: `apps/mobile/metro.config.js`; no change to `libs/ai`.
  Done when: `npx expo export --platform android` bundles, with no `@koloda/ui` module in the bundle.
  Commit: Bundle the Ollama client on the phone
  Depends on: none
  Note: found by bundling after item 3; no plan item ran Metro, since the debug Android build loads JS from the dev
  server.
  `whatwg-fetch`, which `ollama/browser` imports, installs `fetch` only when there is none, so Expo's stays.

- [x] 5. Chat with the assistant on mobile
  Goal: add an Assistant tab between Decks and More.
  It opens the conversation list (`mobile-ai-chat` question 3).
  The list shows conversations newest first, titled by `computeConversationTitle`, with "New conversation".
  Delete asks first.
  A conversation opens a chat screen.
  The chat lists the visible messages (`getVisibleMessages`) and renders a reply's markdown with the card renderer in
  `src/cards`.
  A streaming reply shows as it grows.
  A prompt input sends with the shared orchestration.
  While a run streams, Send becomes Stop, which cancels it.
  A failed run shows its error as `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Error Handling) says.
  It offers Retry as `mobile-ai-chat` question 4 settles.
  With no profile, the screen says so and opens Settings → AI (§AI Profile State).
  Until item 6, a conversation uses the stored profile state or the first profile and its first allowlisted model.
  The keyboard covers neither the input nor the last message.
  Add the messages with their Russian strings.
  Add a Mobile App section to `docs/specs/ASSISTANT-CONVERSATIONS.md` and to
  `docs/specs/ASSISTANT-CONVERSATION-LIST.md`, naming what the phone leaves out (Scope, Out).
  Add the device checks.
  Constraints: `apps/mobile`.
  Done when: component tests with a fake `AIRuntime` cover sending and a streamed reply, Stop, a failed run and its
  Retry, and the no-profile state.
  They also cover opening, starting, and deleting a conversation, and a reply's markdown rendered.
  Commit: Chat with the assistant on mobile
  Depends on: 2, 3, 4
  Note: the chat is the root route `conversation/[id]`, with `new` before the first prompt mints an id; the minted id
  replaces the param, so the input keeps its focus.
  Delete is in the chat's header, not on a list row; a draft deletes without asking.
  The profile and model come from the shared cascade (item 1), so no extra fallback was written.
  A blocked restore shows a message without the recovery screen.
  The submit rule `useAIChatValidation` joined `@koloda/ai-react/profiles`; the engine entry gained the runs atom,
  `getMessageRunId`, `AssistantRun`, and `resetAssistantEngineForTests`.
  The restart test, a save restored into a fresh store, lives in `assistant-restore.test.tsx`: rendering the router
  twice in one test file broke the tests after it.
  The device checks add the first run of the AI packages under Hermes.

- [x] 6. Pick a conversation's model on mobile
  Goal: the chat screen's header opens a picker for the conversation's profile, model, and reasoning effort.
  It follows `docs/specs/ASSISTANT-CONVERSATIONS.md` (§AI Profile State) and `docs/specs/AI-PROVIDERS.md`
  (§Reasoning Effort).
  It goes through the shared profile state: `use-assistant-profile-selection` and `use-global-ai-profile-state`, or
  DOM-free cores of them.
  `use-assistant-profile-selection` reads profiles through the `@koloda/ai-react` root; switch it to
  `@koloda/ai-react/profiles` or split out a core, and export it from item 1's entry.
  The picker offers the profile's allowlisted models.
  A new conversation starts on the last choice, as on desktop.
  The global choice persists in the mobile app's preferences instead of `localStorage`.
  `state/ai-profile-state.ts` takes its storage from the host; desktop and web keep `localStorage`.
  Check the mobile preferences against `docs/decisions/STORAGE-BUCKETS.md`; the choice is device-local.
  Add the messages with their Russian strings.
  Update the specs' Mobile App sections and the device checks.
  Constraints: `apps/mobile`; a core moved out of `libs/assistant-react` or `libs/ai-react` keeps desktop's behavior.
  Done when: component tests cover choosing a profile, a model, and a reasoning level.
  They also cover the allowlist narrowing the models, a new conversation taking the last choice, and a model with no
  reasoning levels showing none.
  A host test covers the choice surviving a fresh store.
  `nx run @koloda/assistant-react:test` passes.
  Commit: Pick a conversation's model on mobile
  Depends on: 5
  Note: the picker is the screen `conversation/[id]/model`, opened from a row above the input, and is built from
  `ChoiceGroup`s: profile, allowed model, reasoning effort.
  The shared cascade needed no core moved: item 1 had already switched it to `@koloda/ai-react/profiles`, which gained
  `filterProfileModelsForPicker`.
  `setAIProfileStateStorage` lets a host replace `localStorage`; the phone keeps the record in `preferences.json` in
  the app's documents, read with `textSync` at boot, and `docs/decisions/STORAGE-BUCKETS.md` lists it.

## Outcome

The phone chats with the assistant: an Assistant tab lists conversations, the chat streams replies with Stop, errors,
and Retry, a model screen picks the profile, model, and reasoning effort, and going to the background stops and saves
a streaming run.

What shipped:

- `@koloda/assistant-react/engine`, a DOM-free entry, and a host-supplied shutdown or suspend signal for the engine
  host; DOM shells pass `subscribeToPageUnload`.
- A `suspend` command in `@koloda/assistant` (question 2): it interrupts and saves streaming runs and keeps the engine
  open, so a backgrounded phone works on return.
- Presets and Templates under a More tab.
- The façade's conversation calls, the shared hosts mounted above every screen, and `queriesAtom` set from the mobile
  queries.
- `apps/mobile/metro.config.js` resolving `ollama` to its fetch-only build; at `648a9fcc` the phone's bundle failed on
  `node:fs`, so the app could not load (item 4, `Escapes: mobile-ai-chat`).
- The chat, the conversation list, delete from the chat's header, and the model picker, with the global choice in
  the phone's `preferences.json`.

Deviations from the plan:

- Item 1 also moved the profile cascade onto `@koloda/ai-react/profiles`, which item 6 had planned, and added no
  no-DOM import test, since it could not fail.
- Item 3 suspends instead of shutting down, after question 2.
- Item 4 was added after bundling showed the failure; the chat and picker became items 5 and 6.
- Item 5 put delete in the chat's header, and the restart test in a file of its own.
- One self-review commit gave the preferences file's best-effort reads and writes their WHY.

`bun run check:push`, `nx run @koloda/mobile:build-android`, and `npx expo export --platform android` passed at
`03ccf844`.
Not verified on a device: no device check ran, including the first run of the AI packages under Hermes (question 1).
The Russian strings were written by the agent and have not been read by a native speaker.

Spec: docs/specs/AI-PROVIDERS.md, docs/specs/ALGORITHMS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/DECKS.md, docs/specs/TEMPLATES.md
Review: blocking 1 (CODE-DOCUMENTATION §Strict Commenting Rules)
Change rounds: 0

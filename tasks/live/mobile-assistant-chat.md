# Mobile assistant chat

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/STORAGE-BUCKETS.md, agents/ASSISTANT-MAP.md, libs/assistant-react/README.md, libs/assistant/README.md, libs/ai-react/README.md, docs/specs/AI-PROVIDERS.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md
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
- Mounting the shared engine host on the mobile app shell, restoring conversations, and flushing saves when the app
  goes to the background.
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

## Plan

## Outcome

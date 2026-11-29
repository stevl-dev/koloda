# Mobile AI chat

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/ASSISTANT-MAP.md, libs/ai/README.md, libs/assistant-react/README.md, libs/assistant/README.md, docs/specs/AI-PROVIDERS.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md
Flow: local

## Intent

Bring the assistant to the phone, starting with what every later assistant feature needs: AI profiles with their keys,
models, and a chat that streams a reply.
This is the first of two tasks.
The second, assistant parity, adds tools (data access, card proposals and adding them to a deck, settings changes with
Undo), attachments, the rest of the conversation list (rename, clone, unread), retry details, revert, and assistant
settings.

Done when the app does the following; the device checks that confirm it run outside this task, except the gate in
the Plan:

- Settings has an AI screen that lists profiles, adds one for any built-in provider, edits it, deletes it, and sets
  its model allowlist, as `docs/specs/AI-PROVIDERS.md` says;
- a profile's keys and header values are stored in the Android Keystore vault, and never shown back;
- the assistant opens a conversation, picks a profile and model for it, sends a prompt, streams the reply, and stops
  a run, as `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Runs) says;
- conversations survive a force-quit;
- each spec this touches says what mobile does and what it leaves out.

What the code holds at `48c459e2`:

- `docs/decisions/MOBILE-HOST.md` (§Ruling) says secrets never pass through JS.
  The rule came from the spike (`tasks/archive/mobile-spike.md`, question 16) for sync tokens, which only the Rust
  engine reads; it records no threat that JS access would expose.
  On mobile, JS, Kotlin, and Rust share one process and one app sandbox, and cards and replies render as native
  views, with no WebView to inject into.
  Desktop's split is a real boundary: the Chromium renderer shows model output, and keys stay in the main process.
  Web already keeps keys in its browser database (`docs/specs/AI-PROVIDERS.md` §Storage).
- `crates/koloda/src/repo/ai.rs` stores a profile's key and header values through `get_secret_store()`, the host
  `SecretStore`.
  On mobile, `modules/koloda-secrets` registers the Kotlin Keystore vault as that store, so the repo's add, update,
  remove, and `get_ai_profile_secrets` work there unchanged.
  The mobile façade (`apps/mobile/src-rust/src/lib.rs`) exposes none of them yet; desktop's addon does
  (`apps/electron/src-rust/src/lib.rs`, `get_ai_profiles` to `remove_ai_profile`, and `get_conversation` to
  `delete_conversation`).
- `AIRuntime` (`libs/ai/src/lib/runtime.ts`) is `listModels` and `chat` by profile id.
  Desktop's main process implements it in `apps/electron/src/ai-ipc.ts`: it loads the secrets per call, then calls
  `fetchModels` or `createAIGenerationClient(secrets).chat`.
- Expo SDK 58 replaces the global `fetch` with `expo/fetch` on native unless `EXPO_PUBLIC_USE_RN_FETCH` is set
  (`node_modules/expo/src/winter/runtime.native.ts`); its response body is a `ReadableStream`, and the runtime
  installs `TextDecoderStream`.
  Nothing has yet run the `ai` package or the `@ai-sdk/*` providers under Hermes.
- `libs/assistant-react`'s root barrel exports DOM UI (`@koloda/ui`).
  Its `state/`, `runs/`, and `persistence/` folders import only `@koloda/*` domain libs, `ai`, `jotai`, `immer`,
  `zod`, `react`, and React Query; `runs/use-assistant-engine-host.ts` adds `window` unload listeners.
- `docs/decisions/STORAGE-BUCKETS.md` makes AI profiles, keys, and conversations device-local, so a fresh phone has
  no profile and nothing arrives by sync.
- The tab bar has five tabs (Lessons, Decks, Presets, Templates, Settings), the most Android's bottom navigation
  holds.

## Scope

In:

- Amending `docs/decisions/MOBILE-HOST.md` (question 1), with the matching rows in
  `docs/decisions/STORAGE-BUCKETS.md` and `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`.
- Façade calls for AI profiles, their secrets, and conversations, copied from the desktop addon and listed in
  `apps/mobile/README.md` (§Copies).
- A mobile `AIRuntime` over the global `fetch`, with every built-in provider.
- A DOM-free entry of `@koloda/assistant-react` for the engine, state, and persistence, so mobile runs the same
  runs and saves as desktop.
- Settings → AI: the profile list, add, edit, delete, and the model allowlist.
- The assistant's place in navigation (question 2), its conversation list as question 3 bounds it, and the chat:
  send, stream, stop, errors, and the per-conversation profile, model, and reasoning effort.
- Rendering a reply's markdown with the card renderer in `src/cards`.
- The Russian strings for each new message.
- Updating `docs/specs/AI-PROVIDERS.md`, `docs/specs/ASSISTANT-CONVERSATIONS.md`,
  `docs/specs/ASSISTANT-CONVERSATION-LIST.md`, and `apps/mobile/README.md` (§Device checks) with each change.
- At Archive, widen the `tasks/DEFERRED.md` handoff "build the mobile app at the tip and run the device checks" to the
  checks this task adds, and the handoff on sharing the Rust host code to the calls this task copies.

Out:

- Tools of any kind: no `tools` in a request, so no data access, card proposals, `add_deck`, or `change_settings`.
- Attachments, mentions, and `koloda:` app links (a link shows as its text).
- Rename, clone, and unread in the conversation list.
- Revert, and retry beyond what question 4 settles.
- Assistant settings (prompt template, temperature): runs use the stored or built-in values.
- Syncing profiles or conversations; they stay device-local.
- Release-build cleartext HTTP for Ollama or LM Studio on the local network (question 5).
- iOS.
- Running the device checks, except the gate after item 3.

## Open questions

- [ ] 1. May an AI key reach JS on mobile? — open.
- [ ] 2. Where does the assistant live, given the five tabs? — open.
  Options: an Assistant tab, with Presets and Templates moving under Settings (or under Decks);
  or an assistant button in the Lessons and Decks headers, with no tab.
  Recommendation: the tab, since the assistant is meant to be the app's main feature.
- [ ] 3. How much of the conversation list does this task build? — open.
  Options: open, start, and delete conversations, newest first, with titles from `computeConversationTitle`;
  or a single conversation that a "New conversation" action clears.
  Recommendation: the first; the engine saves every conversation anyway, and the list is one screen.
- [ ] 4. On a failed run, does this task offer Retry? — open.
  Recommendation: yes, the shared `handleRetry` with the same profile and model; editing the prompt before a retry
  waits for revert in the second task.
- [ ] 5. Do release builds allow plain HTTP, so Ollama or LM Studio on the local network work? — open.
  Debug builds allow it; Android blocks cleartext in release builds by default, which also affects a sync server
  on `http`.
  Recommendation: leave it out here and decide it with the release-build work, for sync and AI together.

## Plan

## Outcome

<what shipped>

Spec: <comma-separated paths under docs/specs/, or none — reason>
Review: <findings by tier with the rule each cites, none, or not run>
Change rounds: <N>

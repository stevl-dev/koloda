# Mobile AI chat

Status: done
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
  checks this task adds, and the handoff on sharing the Rust host code to the calls this task copies; add a handoff
  for plain HTTP in release builds (question 5).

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

- [x] 1. May an AI key reach JS on mobile? — yes, decided 2026-11-29.
  A secret is stored natively, in the Keystore vault.
  It reaches JS only when JS code is what uses it, as AI keys are for the provider request; JS reads it per request
  and never persists it, logs it, or puts it in error details.
  A secret only Rust uses, such as a sync token, stays in Rust.
- [x] 2. Where does the assistant live, given the five tabs? — an Assistant tab, decided 2026-11-29.
  Presets and Templates leave the tab bar for a "More" tab that lists them, so the tabs are Lessons, Decks,
  Assistant, More, and Settings.
- [x] 3. How much of the conversation list does this task build? — open, start, and delete, decided 2026-11-29.
  Conversations list newest first, titled by `computeConversationTitle`; rename, clone, and unread wait for the
  second task.
- [x] 4. On a failed run, does this task offer Retry? — yes, decided 2026-11-29.
  The shared `handleRetry`, with the same profile and model; editing the prompt before a retry waits for revert in
  the second task.
- [x] 5. Do release builds allow plain HTTP, so Ollama or LM Studio on the local network work? — not in this task,
  decided 2026-11-29.
  Debug builds allow it; Android blocks cleartext in release builds by default, which also affects a sync server
  on `http`.
  It is decided with the release-build work, for sync and AI together; Archive adds a handoff.

## Plan

Every item's Done when also includes: `bun run typecheck`, `nx run @koloda/mobile:test`, and
`nx run @koloda/mobile:build-android` pass, and `bun run check:push` is green.
An item that changes user-visible mobile behavior updates `apps/mobile/README.md` (§Device checks) to match.

Gate: after item 3, the human adds a profile on the emulator and sees its models load.
That is the first run of `@ai-sdk/*` and the global `fetch` under Hermes; items 4 to 7 wait for it.
A failure there reopens the plan.

- [x] 1. Store AI profiles on mobile
  Goal: the mobile façade exposes AI profiles and their secrets, and the ruling says when a secret may reach JS.
  Copy `get_ai_profiles`, `get_ai_profile_secrets`, `add_ai_profile`, `update_ai_profile`, and `remove_ai_profile`
  from `apps/electron/src-rust/src/lib.rs` into `apps/mobile/src-rust/src/lib.rs`, as the other copied calls are,
  and regenerate the bindings (`nx run @koloda/mobile-native:bindings`).
  `src/host/facade.ts` wraps them; the public reads keep `koloda`'s redaction (`apiKey: null`, `hasSecrets`).
  `getAiProfileSecrets` is exported only to the AI runtime module item 2 adds; say so in a WHY comment.
  Amend `docs/decisions/MOBILE-HOST.md` (§Ruling, §Why) with question 1's answer, and add to its rejected designs
  the provider request through Rust or Kotlin, which would reimplement every provider the TS registry already has.
  Update `docs/decisions/STORAGE-BUCKETS.md`'s AI keys row and `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`'s line
  on where hosts keep keys to name the Android Keystore vault.
  Update `docs/specs/AI-PROVIDERS.md` (§Storage): on the phone, keys and header values sit in the Keystore vault.
  Add the calls to `apps/mobile/README.md` (§Copies).
  Constraints: `apps/mobile` (`src-rust`, `src/host`), `@koloda/mobile-native`, the three decisions, the spec.
  No change to `crates/koloda`.
  Done when: façade Rust tests with an in-memory secret store cover add, a redacted read, a secrets read, update with
  a replaced key, and remove dropping the stored key; `nx run @koloda/mobile:test-rust` passes; a host test covers the
  JSON to domain mapping.
  Commit: Store AI profiles on mobile
  Depends on: none
  Note: no host test of the JSON mapping: the AI queries pass the façade's JSON through the shared `read`, whose
  test is `src/host/facade.test.ts`, so a new one would be wiring only (`agents/TESTING.md` §When tests are required).
  `getAiProfileSecrets` has no query; item 2's runtime calls the façade directly.

- [x] 2. Run AI requests on mobile
  Goal: `apps/mobile/src/host/ai-runtime.ts` implements `AIRuntime` as `apps/electron/src/ai-ipc.ts` does, in-process:
  `listModels` reads the profile's secrets and calls `fetchModels`; `chat` reads them and calls
  `createAIGenerationClient(secrets).chat` with the request, its chunk callback, and the abort signal.
  It binds no tools; a request that carries tools fails with a typed `AIError`, since tools come in the second task.
  Secrets live only in the call's scope: not in an atom, a query, a log line, or an error's details; wrap errors with
  `toAIError` and check that none carries the key.
  The app sets `aiRuntimeAtom` to it at startup.
  Read the installed `ai`, `@ai-sdk/provider-utils`, and each `@ai-sdk/*` provider for what they need from the
  runtime (streams, `TextDecoderStream`, `crypto`, `Buffer`, dynamic `import()`), and check each against Expo 58's
  native runtime and Metro.
  Fill a gap with an Expo-provided global, or record it as a finding; adding a polyfill package follows
  `agents/DEPENDENCIES.md`.
  Record what you found in `apps/mobile/README.md` (§Findings).
  Constraints: `apps/mobile/src/host`, the app's startup, `apps/mobile/metro.config.js` if Metro needs it.
  No change to `libs/ai` unless a provider cannot load under Metro; then stop and ask.
  Done when: Jest tests with a fake `fetch` that streams an SSE body cover a streamed reply, an abort mid-stream, a
  provider error, a missing profile, and a key absent from every error; `listModels` is covered for one provider.
  Commit: Run AI requests on mobile
  Depends on: 1
  Note: the shared request always names the assistant's tools, so the runtime drops them instead of failing.
  Jest cannot evaluate the providers' dynamic `import()`, so the test stubs the client; streaming, aborts, and
  provider errors stay with `libs/ai`'s tests, and the gate checks them under Hermes.
  `ai-sdk-ollama` needs `crypto.randomUUID()`, which Hermes lacks; the runtime installs one over the façade's `newId`.

- [x] 3. Manage AI profiles in mobile settings
  Goal: Settings gets an AI row, opening `apps/mobile/src/app/(tabs)/settings/ai.tsx`: the profile list as
  `docs/specs/AI-PROVIDERS.md` (§Profile List) says, with "Add a profile".
  Adding opens a form: the provider (every built-in provider; the phone has no CORS limit), the title, and the
  provider's secret fields from `aiSecretsValidation`, with the plain HTTP warning (§Plain HTTP) from the shared rule
  in `libs/ai`.
  Editing shows a stored key as stored, with Replace (§Editing a Profile); Delete asks first (§Deleting a Profile).
  A profile's editor holds its model allowlist (§Allowlist): the models `listModels` returns, a search, and checkboxes;
  a failed listing says why and offers Try again.
  Forms validate with the shared schemas and keep the draft on an error, as the other mobile forms do.
  Add the messages with their Russian strings, and a Mobile App section to `docs/specs/AI-PROVIDERS.md`: every
  provider is available, and what the phone leaves out.
  Add device checks for adding, editing, deleting, the allowlist, and the key never shown back.
  Constraints: `apps/mobile`; DOM-free helpers it needs from `libs/ai` or `libs/settings-react` move behind a DOM-free
  entry, with desktop importing them from there.
  Done when: component tests cover adding a profile for a key provider and for a keyless local one, a validation
  error keeping the draft, Replace on a stored key, delete with its confirmation, the plain HTTP warning, the
  allowlist saved, and a failed listing; then the gate above.
  Commit: Manage AI profiles in mobile settings
  Depends on: 2
  Note: the list is `settings/ai.tsx`; add, edit, and models are root routes under `ai-profile/`, as presets are.
  The form rules come from a new DOM-free entry, `@koloda/settings-react/ai-settings`, with the two plain HTTP
  predicates moved beside `isPlainHttpToPublicHost`; the model list from `@koloda/ai-react/profiles`.
  Models drops the cached list when its button is pressed, so the screen fetches on every open.
  A single-file Jest run does not exit on its own, before this task too; pass `--forceExit`.

- [ ] 4. Export the assistant engine without the DOM
  Goal: add a DOM-free entry to `@koloda/assistant-react`, as `@koloda/srs-react/cards` is, exporting what a native
  host needs from `state/`, `runs/`, and `persistence/`: the conversation store and actions, the run orchestration,
  the execution port, the persistence host and restore, and the engine host's shutdown.
  Move the `window` unload listeners out of `runs/use-assistant-engine-host.ts` into the DOM side, so the shared hook
  takes the shutdown trigger from its host; desktop and web keep `pagehide` and `beforeunload`.
  The entry must load without `@koloda/ui`, `@koloda/ai-react`, or a DOM global; a test imports it with no DOM.
  Update `libs/assistant-react/README.md` and `agents/ASSISTANT-MAP.md` for the entry.
  Constraints: `libs/assistant-react`; no behavior change on desktop or web.
  Done when: `nx run @koloda/assistant-react:test` passes, plus the shared checks.
  Commit: Export the assistant engine without the DOM
  Depends on: none

- [ ] 5. Persist assistant conversations on mobile
  Goal: copy `get_conversation`, `get_conversations`, `set_conversation`, and `delete_conversation` into the mobile
  façade and regenerate the bindings; add them to the mobile queries and to `apps/mobile/README.md` (§Copies).
  Mount the shared engine host on the app shell with item 4's entry, as desktop's `components/app.tsx` does, and
  restore conversations as desktop does.
  Its shutdown trigger is the app going to the background (`AppState`), which interrupts streaming runs and flushes
  saves within the shared timeout; read how Android freezes a backgrounded app in §Findings first.
  Constraints: `apps/mobile` (`src-rust`, `src/host`, the root layout), `@koloda/mobile-native`.
  Done when: façade Rust tests cover a set, a get, the list, and a delete; a host test covers a save, a restore after
  a fresh store, and the background flush interrupting a streaming run.
  Commit: Persist assistant conversations on mobile
  Depends on: 1, 4

- [ ] 6. Chat with the assistant on mobile
  Goal: the tab bar becomes Lessons, Decks, Assistant, More, and Settings (question 2).
  More lists Presets and Templates, which open their current list screens; their routes move under the More tab, and
  every link into them follows.
  The Assistant tab opens the conversation list (question 3): newest first, titled by `computeConversationTitle`,
  with "New conversation", and Delete asking first; a conversation opens a chat screen.
  The chat lists the visible messages (`getVisibleMessages`), renders a reply's markdown with the card renderer in
  `src/cards`, and shows a streaming reply as it grows.
  A prompt input sends with the shared orchestration; while a run streams, Send becomes Stop, which cancels it.
  A failed run shows its error as `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Error Handling) says, with Retry as
  question 4 settles.
  With no profile, the screen says so and opens Settings → AI (§AI Profile State).
  The keyboard covers neither the input nor the last message.
  Add the messages with their Russian strings; add a Mobile App section to
  `docs/specs/ASSISTANT-CONVERSATIONS.md` and to `docs/specs/ASSISTANT-CONVERSATION-LIST.md`, naming what the phone
  leaves out (Scope, Out); add the device checks.
  Update the device checks that open the Presets and Templates tabs to go through More.
  Constraints: `apps/mobile`.
  Done when: component tests with a fake `AIRuntime` cover sending and a streamed reply, Stop, a failed run and its
  Retry, the no-profile state, opening, starting, and deleting a conversation, and a reply's markdown rendered.
  Commit: Chat with the assistant on mobile
  Depends on: 3, 5

- [ ] 7. Pick a conversation's model on mobile
  Goal: the chat screen's header opens a picker for the conversation's profile, model, and reasoning effort, by
  `docs/specs/ASSISTANT-CONVERSATIONS.md` (§AI Profile State) and `docs/specs/AI-PROVIDERS.md` (§Reasoning Effort),
  through the shared profile state (`use-assistant-profile-selection`, `use-global-ai-profile-state`, or their
  DOM-free cores).
  It offers the profile's allowlisted models, and a new conversation starts on the last choice, as on desktop.
  The global choice persists in the mobile app's preferences instead of `localStorage`.
  Add the messages with their Russian strings, and update the specs' Mobile App sections and the device checks.
  Constraints: `apps/mobile`; a DOM-free core moved out of `libs/assistant-react` or `libs/ai-react` keeps desktop's
  behavior.
  Done when: component tests cover choosing a profile, a model, and a reasoning level, the allowlist narrowing the
  models, a new conversation taking the last choice, and a model with no reasoning levels showing none.
  Commit: Pick a conversation's model on mobile
  Depends on: 6

## Outcome

The phone stores AI profiles and sends AI requests, and Settings → AI manages the profiles; there is no chat yet.
The human archived the task after item 3, before the gate, so items 4 to 7 are unchecked and handed off in
`tasks/DEFERRED.md`, with question 2's tab layout, question 3's list, and question 4's Retry carried with them.

What shipped:

- The ruling (question 1): `docs/decisions/MOBILE-HOST.md` lets a secret reach JS only when JS uses it, as AI keys
  do for the provider request; sync tokens stay in Rust.
  `docs/decisions/STORAGE-BUCKETS.md` and `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` name the Keystore vault.
- The façade's AI profile calls, copied from the desktop addon; keys go through `koloda`'s repo into the vault, and
  the public reads keep their redaction.
- `src/host/ai-runtime.ts`: `AIRuntime` in process, set at boot; it reads a profile's secrets per request and drops
  the tool names the shared request always carries.
  It installs `crypto.randomUUID` over the façade's `newId`, which `ai-sdk-ollama` needs and Hermes lacks.
- Settings → AI: the profile list, add with any provider, edit with Replace for a stored key, delete, and the model
  allowlist, through two new DOM-free entries, `@koloda/settings-react/ai-settings` and `@koloda/ai-react/profiles`.

Deviations from the plan:

- Item 1 added no host test of the JSON mapping; the AI queries are wiring over the shared `read`.
- Item 2 drops tools instead of failing on them, since every shared request names them; its test stubs the provider
  client, because Jest cannot evaluate the providers' dynamic `import()`.
- Item 3 put add, edit, and models on root routes under `ai-profile/`, and the phone has no image or PDF input
  switches.

`bun run check:push` and `nx run @koloda/mobile:build-android` passed after each item, at `22ae7cd1`, `e0f822a0`,
and `3e1be8cc`.
Not verified on a device: no device check ran, and the gate after item 3, which is the first run of the AI packages
under Hermes, has not run.
The Russian strings were written by the agent and have not been read by a native speaker.

Spec: docs/specs/AI-PROVIDERS.md
Review: none
Change rounds: 0

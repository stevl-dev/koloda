# Attached files and mentions in the phone's assistant

Status: done
Guides: agents/ASSISTANT-MAP.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/AI-MODEL-INPUT.md, docs/specs/AI-PROVIDERS.md, libs/assistant-react/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/VERIFY.md, agents/DEPENDENCIES.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md
Flow: local

## Intent

A phone user can attach images, PDF files, and text files to a prompt, and mention a deck, template, or preset in it,
as on desktop.
Today the phone's composer takes text only.

Done when the phone's composer attaches files and offers mentions, a sent message shows its files and mentions,
the model receives them, and reverting puts them back in the prompt.

Source: `tasks/DEFERRED.md` (§apps/mobile), the handoff from `tasks/archive/mobile-assistant-chat.md`.
Its evidence: `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App) ends with "The phone leaves out attached files
and mentions."
The entry names what the work needs: a native file picker, the image and PDF input switches, and a mention picker.

What exists already:

- The rules: `docs/specs/ASSISTANT-MESSAGES.md` (§Attaching Files, §Mentions) and `docs/specs/AI-MODEL-INPUT.md`.
- Storage: `koloda-host` has `add_conversation_attachment`, `get_conversation_attachment`, and
  `sweep_conversation_attachments`, which the phone's `dispatch` can already run; the phone's queries do not call them.
- The run side is shared: `use-run-orchestration.ts` sends prompt files by attachment id, and `chat-stream.ts` reads
  them through the request's `loadFile`, which the phone's `ai-runtime.ts` does not pass yet.
- Mentions are text markup (`@[Title](deck:id)`, `libs/ai/src/lib/mentions.ts`); the phone already shows a sent
  message's mentions as their titles.
- The desktop's attach and mention UI is DOM-bound: `assistant-prompt-attachments.tsx` (react-aria `FileTrigger`,
  paste, drop), `conversation-files.ts` (DOM `File`, `createImageBitmap`), and `ai-chat-prompt-input.tsx` (a token
  field). The rules in them that need no DOM (kinds, limits, input states, refused kinds) can be shared.
- `docs/specs/AI-PROVIDERS.md` is at 16,325 of the 16 KB a help topic may take (`tools/docs.test.ts`).

## Scope

In:

- Attaching files from the phone's composer, their previews and chips, errors, and the submit block.
- The model receiving the files; a sent message showing them; revert and restore keeping them.
- Removing files no saved conversation uses, once per app session, as on desktop.
- Mentions: the `@` list, picking, how a mention shows in the prompt, and revert.
- The specs and help topics that say the phone leaves these out, and the device checks.

Out:

- Pasting and dropping files: React Native's text input receives neither.
- Desktop and web: their behavior stays as it is.
- Syncing conversations or their files: they stay on the device (`docs/specs/ASSISTANT-CONVERSATIONS.md`).
- The iOS port (`tasks/DEFERRED.md`, §apps/mobile).
- Device checks: the human runs them with the rest (`tasks/DEFERRED.md`, §apps/mobile).

## Open questions

- [x] 1. How does the user pick a file: the system file picker only (`expo-document-picker`), or also the photo
  library and the camera (`expo-image-picker`)? — the system file picker only.
  Android's picker already lists Photos and Downloads, and takes every accepted kind.
  `expo-document-picker` 58.0.5, the version Expo 58 pins (https://www.npmjs.com/package/expo-document-picker):
  released 2026-11-11, about 6.3M downloads a week, maintained by the Expo team.
- [x] 2. A text input cannot hold chips; how does a picked mention show in the prompt? — as `@Title` inline, in the
  link color, where it was picked.
  It stays one unit: an edit that reaches into it removes it whole, and the prompt keeps its markup, so the model
  still gets the id.
  A sent message shows its mentions the same way.
- [x] 3. Does the phone get the "Accepts images" and "Accepts PDF" switches in its models screen? — yes.
  Without them, an image or a PDF never goes to a model whose input is unknown, such as any model of an
  OpenAI-compatible or LM Studio profile.
  The line in `AI-PROVIDERS.md` (§Mobile App) that says the phone has none goes, so that spec shrinks and needs no
  split.

## Plan

- [x] 1. Store, send, and sweep the phone's attached files
  Goal: The phone stores a conversation's files and sends them to the model; no screen attaches one yet.
  `createMobileQueries` (`apps/mobile/src/host/queries.ts`) implements `getConversationAttachmentQuery`,
  `addConversationAttachmentMutation`, and `sweepConversationAttachmentsMutation` over the existing host commands,
  with the query keys the shared code uses (`queryKeys.conversationAttachments`).
  `createMobileAIRuntime` (`apps/mobile/src/host/ai-runtime.ts`) passes `loadFile` to `chat`, reading
  `get_conversation_attachment` as desktop's `loadChatFile` does (`apps/electron/src/ai-ipc.ts`).
  Once per app session, the phone removes files no saved conversation uses that were attached more than a day earlier,
  as desktop's `use-attachment-sweep.ts` does (`docs/specs/ASSISTANT-CONVERSATIONS.md` §What Doesn't Get Saved).
  Bytes cross the wire as base64 on both native hosts, so desktop's codec moves to `@koloda/native-host`.
  Constraints: desktop and web behave as before; no UI change.
  Done when: Jest tests show the runtime's `loadFile` reading a stored file, and the sweep running once per session;
  `bun run test:libs`, the mobile Jest suite, and the typecheck pass.
  Commit: Store, send, and sweep the phone's attached files
  Depends on: none

- [x] 2. Attach files from the phone's composer
  Goal: The phone's composer attaches images, PDF files, and text files, as `docs/specs/ASSISTANT-MESSAGES.md`
  (§Attaching Files) says, through an attach button only.
  Add `expo-document-picker` 58.0.5 (question 1).
  Move the attach rules in `libs/assistant-react` that need no DOM (file kinds, accepted types, size and format
  checks, `getInputStates`, `getRefusedKinds`, and the attach flow of `useAssistantFileAttach`) to modules the
  DOM-free `./engine` entry exports (`libs/assistant-react/README.md` §DOM-free entry), so both hosts attach by the
  same rules; reading a DOM `File`, paste, and drop stay with desktop.
  The button sits beside the prompt and is hidden while no model is selected; it picks several files of the accepted
  kinds.
  Each picked file is typed by its type, then its extension, then its first bytes for an image; it is checked for
  size and format as desktop checks it, and stored in the conversation it was attached in.
  An image's width and height come from decoding it natively, since Hermes has no `createImageBitmap`.
  An image or a PDF the selected model does not accept is refused with the reason desktop gives.
  Each attached image shows as a thumbnail above the prompt, each other file as a chip with its name, each with a
  remove button; a refused or failed file shows its error and the others still attach.
  Submit is blocked, with the reason above the prompt, while the prompt or the visible conversation holds a kind the
  model does not accept (`useAIChatValidation`'s `hasAttachments` and `areAttachmentsBlocked`).
  A sent user message shows its thumbnails and chips above its text; reverting puts its files back in the prompt.
  In `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App), the phone attaches files through the button only, and
  leaves out only mentions until item 4; run `bun run gen:help`.
  Add device checks to `apps/mobile/README.md` (§Device checks).
  Constraints: desktop and web behave as before; English and Russian strings; the native module needs a fresh native
  build, which the human runs with the device checks.
  Done when: the moved rules keep their tests; Jest tests cover the button's absence with no model, attaching each
  kind, a too-large and a mistyped file, a refused kind, removing a file, the submit block, a sent message's files,
  and revert; `check:i18n`, `check:docs`, lint, and the mobile typecheck pass, and a Metro bundle
  (`nx run @koloda/mobile:bundle`) builds.
  Commit: Attach files from the phone's composer
  Depends on: 1

- [x] 3. Add the image and PDF input switches to the phone's models screen
  Goal: The phone's models screen (`apps/mobile/src/components/ai-profile-models.tsx`) shows "Accepts images" and
  "Accepts PDF" beside a model whose input is unknown, as `docs/specs/AI-MODEL-INPUT.md` (§Switches) says, and saves
  them with the allowlist in the profile's `imageInputModelIds` and `pdfInputModelIds`, as desktop's
  `settings-ai-profile-models.tsx` does.
  Remove "The phone has no switches for image or PDF input." from `docs/specs/AI-PROVIDERS.md` (§Mobile App);
  run `bun run gen:help`.
  Add a device check.
  Constraints: phone only; English and Russian strings.
  Done when: Jest tests cover each switch showing only for an unknown input, its default off, and saving; with a switch
  on, the composer attaches that kind; `check:i18n`, `check:docs`, lint, and the mobile typecheck pass.
  Commit: Add the image and PDF input switches to the phone's models screen
  Depends on: 2

- [x] 4. Mention decks, templates, and presets in the phone's prompt
  Goal: The phone's prompt offers mentions as `docs/specs/ASSISTANT-MESSAGES.md` (§Mentions) says.
  Typing `@` at the start or after a space opens a list of the user's decks, templates, and presets, sorted by title,
  each row naming its kind; text after `@` filters it by title, ignoring case; it closes when nothing matches, and
  an `@` inside a word opens none.
  Tapping a row replaces the `@` and its filter with the mention (question 2): the prompt keeps the markup
  (`formatMention` in `libs/ai/src/lib/mentions.ts`) and shows `@Title` in the link color; an edit that reaches
  into a mention removes it whole.
  A sent user message shows its mentions the same way; Copy copies their titles, as today.
  Revert, restore, and the saved unsent prompt keep mentions, since they live in the prompt's text.
  In `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App), replace "The phone leaves out attached files and
  mentions." with how a mention shows on the phone; run `bun run gen:help`.
  Add device checks.
  Constraints: phone only; English and Russian strings; the keyboard rules of §Mentions (arrows, Enter, Escape,
  hotkeys) have no phone equivalent.
  Done when: Jest tests cover opening, filtering, and closing the list, an `@` inside a word, picking, deleting into a
  mention, a sent message's mentions, and the markup reaching the run; `check:i18n`, `check:docs`, lint, the mobile
  typecheck, and a Metro bundle pass.
  Commit: Mention decks, templates, and presets in the phone's prompt
  Depends on: 2

## Outcome

The phone's assistant attaches images, PDF files, and text files through an Attach button and the system file picker,
and mentions decks, templates, and presets after an `@`.
Its models screen has the "Accepts images" and "Accepts PDF" switches.

- The phone stores, sends, and sweeps conversation files over the existing host commands; the base64 codec moved to
  `@koloda/native-host`.
- The DOM-free attach rules and the attach flow moved from desktop's `assistant-prompt-attachments.tsx` and
  `conversation-files.ts` into `conversation-file-rules.ts` and `use-conversation-file-attach.ts`, which the engine
  entry exports; desktop reads a DOM `File` through them, the phone a picked file.
- A mention shows as `@Title` in the link color; the prompt keeps its markup, and an edit that reaches into a mention
  removes it whole (`apps/mobile/src/components/prompt-mentions.ts`).
- An extra commit fixed item 1's section pointer, which `check:docs` could not follow past an apostrophe.
- Another gave item 1's 20 MiB base64 round-trip test a 30 s timeout after it timed out on CI.
- Self-review also moved the file remove button inside its file, since Android takes no touch outside a view's
  parent, and encoded each thumbnail once per read.
- No device check has run; they need a fresh native build for `expo-document-picker` (`tasks/DEFERRED.md`,
  §apps/mobile).

Spec: docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/AI-PROVIDERS.md
Review: blocking 1 (CODE-STYLE §Props Types)
Change rounds: 0

# Attached files and mentions in the phone's assistant

Status: draft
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

- [ ] 1. How does the user pick a file: the system file picker only (`expo-document-picker`), or also the photo
  library and the camera (`expo-image-picker`)? — open
- [ ] 2. A text input cannot hold chips; how does a picked mention show in the prompt? — open
- [ ] 3. Does the phone get the "Accepts images" and "Accepts PDF" switches in its models screen? — open
  Without them, an image or a PDF never goes to a model whose input is unknown, such as any model of an
  OpenAI-compatible or LM Studio profile.

## Plan

Written once the open questions are answered.

## Outcome

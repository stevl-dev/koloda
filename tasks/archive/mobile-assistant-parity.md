# Mobile assistant parity

Status: done
Guides: agents/TASKS.md, agents/IMPLEMENTATION-PLAN.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/ASSISTANT-MAP.md, libs/assistant-react/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-SETTINGS.md
Flow: local

## Intent

Bring the assistant's remaining chat and list features to the phone, except files and mentions.
This takes part of the `tasks/DEFERRED.md` handoff "bring the rest of the assistant to the phone", read at `629ad0e6`.
That entry lists: attachments, mentions, revert, copy, message times, clone, unread and working indicators,
the recovery screen, and assistant settings.
This task takes all of them but attachments and mentions.

Done when the phone does the following.
The device checks that confirm it run outside this task.

- Each user message shows when it was sent, as ASSISTANT-MESSAGES.md (§Message Display) says,
  and offers Copy and Revert.
- A finished assistant turn offers Copy, as ASSISTANT-MESSAGES.md (§Copying a Message) says.
- Revert hides the turn and those after it and pre-fills the prompt; Restore, near the prompt, undoes it;
  sending the pre-filled prompt deletes the hidden turns (ASSISTANT-MESSAGES.md (§Reverting the Conversation)).
- The Assistant tab's list shows each row's age and the working and unread indicators
  (ASSISTANT-CONVERSATION-LIST.md (§Conversation List)).
- The open conversation's header offers Clone, which opens the copy (ASSISTANT-CONVERSATION-LIST.md (§Clone)).
- A conversation whose restore is blocked shows the recovery screen with Reset and Delete
  (ASSISTANT-CONVERSATIONS.md (§Restore)).
- The user edits the assistant's prompt source, custom prompt, and temperature on the phone (ASSISTANT-SETTINGS.md).

What the code holds at `629ad0e6`:

- The phone's chat is `apps/mobile/src/components/assistant-chat.tsx`, on the conversation route
  `apps/mobile/src/app/conversation/[id]/index.tsx`, whose header holds Delete
  (`components/delete-conversation.tsx`).
  The list is `components/conversations-list.tsx`; it reads `getConversationsQuery`, whose rows carry `updatedAt`,
  `hasTurns`, and `isUnread`.
- A blocked restore shows only the text `mobile.assistant.blocked`.
- The phone imports the shared chat state from `@koloda/assistant-react/engine` (`libs/assistant-react/src/engine.ts`),
  the DOM-free entry; nothing in it may import UI or a DOM global.
  `RunController` already has `revert` and `restore`.
  `cloneConversationAtom`, `assistantRevertStateAtom`, `assistantConversationCanCloneAtom`,
  `activeRunConversationIdsAtom`, `unreadConversationIdsAtom`, `loadedConversationIdsAtom`, and
  `serializeGeneratedCards` exist in `libs/assistant-react/src/lib/state/` but are not exported there.
- The desktop's versions live in `libs/assistant-react/src/lib/ui/`: `copy-message-button.tsx`,
  `message-timestamp.tsx`, `revert-message-button.tsx`, `revert-banner.tsx`, `conversation-list-timestamp.tsx`
  (the relative-age formatter and a shared minute clock, in a file that renders `<time>`),
  `clone-conversation-button.tsx`, `assistant-conversation-recovery.tsx` (reset and delete logic inside a DOM
  component), and `assistant-settings.tsx` with `assistant-settings-prompt-editor.tsx`.
  The turn's copy text is built in `use-assistant-message-renderer.tsx`: serialized cards, then the text with
  `replaceAppLinksWithText` from `@koloda/ai`.
- `settings.ai`, profiles and `assistant`, is device-local (`docs/decisions/STORAGE-BUCKETS.md`).
  The phone's runs already read `assistant` through `getSettingsQuery("ai")`, and its façade saves settings.
  The schemas are `assistantSettingsFormSchema` and `assistantSettingsValidation` in `@koloda/ai`.
- `expo-clipboard` is already a dependency of the app, so copy needs no native build.

## Scope

In:

- The seven features in Intent, on the phone, with their English and Russian strings.
- DOM-free cores moved out of desktop components where the phone needs the same logic; the desktop then uses them.
- The `## Mobile App` sections of ASSISTANT-CONVERSATIONS.md, ASSISTANT-CONVERSATION-LIST.md, and
  ASSISTANT-CARD-GENERATION.md, a new one in ASSISTANT-SETTINGS.md, and `docs/help/mobile/APP-MAP.md`.
- Device checks for each feature in `apps/mobile/README.md` (§Device checks).
- At Archive, trim the `tasks/DEFERRED.md` handoff to attachments and mentions, and add this task's device checks to
  the handoff that collects the unrun ones.

Out:

- Attached files and mentions: they need a native file picker, the image and PDF input switches, and a mention
  picker; a task of their own.
  `docs/specs/AI-PROVIDERS.md` is at 16,291 of 16,384 bytes, so that task splits it first.
- The phone reopening the last open conversation; the spec keeps the list as the tab's start.
- Running the device checks.

## Open questions

- [x] Where do the assistant settings open on the phone? — a row on Settings → AI, above the profiles, opening a
  screen of its own; the `settings/ai` app link then reaches it too.
  The desktop opens them from the chat's footer.
- [x] How does the phone set the temperature? — the number field the preset editor uses
  (`components/number-input.tsx`), 0 to 2 in steps of 0.1.
  A slider needs a native dependency and a new native build.

## Plan

- [x] 1. Show message times and Copy in the phone's chat
  Goal: each user message shows its sent time, "Today" and the time or the date and the time, as
  ASSISTANT-MESSAGES.md (§Message Display) says, with the timestamp format the phone already applies elsewhere
  (`useTimestampFormatter` from `@koloda/core-react`).
  Each user message with text offers Copy, which copies its text with mentions as `@` and the title
  (`replaceMentionsWithTitles`).
  An assistant turn offers Copy once its run has ended and the turn has something to copy: the serialized cards,
  then the text with app links as their text, exactly as the desktop's `use-assistant-message-renderer.tsx` builds it.
  Copy uses `expo-clipboard`.
  Move the copy-text rule and the today-or-date label rule into DOM-free functions in `@koloda/assistant-react`,
  exported from the `engine` entry, and have the desktop's renderer and `message-timestamp.tsx` use them.
  Update ASSISTANT-CONVERSATIONS.md (§Mobile App) and ASSISTANT-CARD-GENERATION.md (§Mobile App), which say the phone
  leaves copy and times out; run `bun run gen:help`.
  Constraints: no new dependency; desktop behavior unchanged; the `engine` entry stays DOM-free.
  Done when: mobile Jest tests cover the time label, a user message's copy, a finished turn's copy with cards and an
  app link, and no copy while streaming; `nx run @koloda/mobile:test`, `nx run @koloda/mobile:typecheck`,
  `bun run check:push`, and `npx expo export --platform android` pass; device checks added.
  Commit: Show message times and Copy in the phone's chat
  Depends on: none

- [x] 2. Revert and restore turns in the phone's chat
  Goal: each user message offers Revert, whatever its turn's status.
  It calls `controller.revert(messageId, promptInput)` and puts the returned text in the prompt;
  while `assistantRevertStateAtom` is set, a bar above the prompt says the conversation is reverted and offers
  Restore, which calls `controller.restore()` and puts its text back.
  Sending deletes the hidden turns, which the shared engine already does.
  Behavior follows ASSISTANT-MESSAGES.md (§Reverting the Conversation); export what the phone needs from the
  `engine` entry.
  Update ASSISTANT-CONVERSATIONS.md (§Mobile App); run `bun run gen:help`.
  Constraints: no change to the shared revert logic.
  Done when: mobile Jest tests cover revert pre-filling the prompt and hiding the turns, Restore returning the earlier
  prompt, and revert during a streaming run; the commands of item 1 pass; device checks added.
  Commit: Revert and restore turns in the phone's chat
  Depends on: 1

- [x] 3. Show age, working, and unread on the phone's conversation list
  Goal: each row of the Assistant tab's list shows its relative age from `updatedAt`, a working indicator while a run
  streams, and an unread indicator, with the working indicator taking precedence, as
  ASSISTANT-CONVERSATION-LIST.md (§Conversation List) says.
  Unread comes from `unreadConversationIdsAtom` for loaded conversations and from the row's `isUnread` otherwise,
  as the desktop list does.
  Move `formatConversationListRelativeTime` and the minute clock out of `conversation-list-timestamp.tsx` into a
  DOM-free module exported from the `engine` entry, with the desktop component using it.
  Each indicator has an accessible label.
  Update ASSISTANT-CONVERSATION-LIST.md (§Mobile App); run `bun run gen:help`.
  Constraints: the list's order and the dim draft name stay as they are.
  Done when: mobile Jest tests cover the age label, a working row, an unread row from the store and from the list
  row, and a working row that is also unread; the commands of item 1 pass; device checks added.
  Commit: Show age, working, and unread on the phone's conversation list
  Depends on: none

- [x] 4. Clone a conversation from the phone's chat header
  Goal: the open conversation's header offers Clone beside Delete, enabled when `assistantConversationCanCloneAtom`
  allows it.
  Clone calls `cloneConversationAtom` and replaces the route with the clone's, so Back returns to the list.
  Behavior follows ASSISTANT-CONVERSATION-LIST.md (§Clone).
  Update ASSISTANT-CONVERSATION-LIST.md (§Mobile App); run `bun run gen:help`.
  Constraints: no change to the shared clone logic.
  Done when: mobile Jest tests cover Clone disabled during the first run, and a clone opening with the same turns
  and an empty prompt; the commands of item 1 pass; device checks added.
  Commit: Clone a conversation from the phone's chat header
  Depends on: none

- [x] 5. Show the recovery screen on the phone
  Goal: a conversation whose restore is blocked shows the recovery screen in place of the chat: it says why,
  and offers Reset and Delete, each after a confirmation, as ASSISTANT-CONVERSATIONS.md (§Restore) says.
  Move the reset and delete logic out of `assistant-conversation-recovery.tsx` into a DOM-free hook exported from the
  `engine` entry, keeping its WHY comments, with the desktop screen using it.
  A failed reset or delete shows its error and leaves the conversation as it was.
  Update ASSISTANT-CONVERSATIONS.md (§Mobile App); run `bun run gen:help`.
  Constraints: the stored row is still touched only by Reset or Delete.
  Done when: mobile Jest tests cover a blocked conversation showing the screen, Reset opening an empty conversation
  under the same id, Delete returning to the list, and a failed reset; desktop recovery tests still pass;
  the commands of item 1 pass; device checks added.
  Commit: Show the recovery screen on the phone
  Depends on: none

- [x] 6. Edit the assistant's settings on the phone
  Goal: the phone edits the prompt source (Default or Custom), the custom prompt, and the temperature, as
  ASSISTANT-SETTINGS.md says, on a screen opened from a row on Settings → AI (question 1),
  with the temperature as a number field (question 2).
  Default shows the built-in prompt, selectable but not editable; the first switch to Custom copies it in.
  Save validates with `assistantSettingsFormSchema`, saves through the phone's settings mutation, and shows a rejected
  value under its field; leaving the screen discards unsaved edits.
  Add §Mobile App to ASSISTANT-SETTINGS.md; drop "assistant settings" from what ASSISTANT-CONVERSATIONS.md
  (§Mobile App) says the phone leaves out; add the place to `docs/help/mobile/APP-MAP.md`; run `bun run gen:help`.
  Constraints: the desktop dialog unchanged; no new dependency.
  Done when: mobile Jest tests cover switching sources, the first switch to Custom, saving, an out-of-range
  temperature, and discarding on leave; the commands of item 1 pass; device checks added.
  Commit: Edit the assistant's settings on the phone
  Depends on: none

## Outcome

The phone's assistant has every chat and list feature but attached files and mentions.

What shipped:

- Message times and Copy on prompts and finished replies, through `expo-clipboard`.
- Revert under each prompt, and Restore above the input while reverted.
- The list's age and running and unread dots.
- Clone in the conversation's header, opening the copy in place of its source.
- The recovery screen, with Reset, for a conversation whose restore is blocked.
- Settings → AI → Assistant: the prompt source, the custom prompt, and the temperature.
- DOM-free cores in `@koloda/assistant-react`, used by both apps: a turn's copy text, a message's sent time,
  `conversation-list-age.ts`, `useResetBlockedConversation`, and `closeConversationAtom`.

Deviations from the plan:

- Item 3 also closes the conversation when the phone's chat unmounts; without it, a run that ended after going back
  to the list was marked read, so the unread dot never showed.
  It also made the test fixture return conversation times as ISO strings, as the façade does.
- Item 5 keeps Delete in the header instead of repeating it on the recovery screen.
- Item 6 rounds a typed temperature to a tenth, matching the desktop slider's steps.
- One self-review commit updated `libs/assistant-react/README.md` (§DOM-free entry).

`bun run check:push` and `npx expo export --platform android` passed after each item.
Not verified on a device: no device check ran.
The Russian strings were written by the agent and have not been read by a native speaker.

Spec: docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-SETTINGS.md
Review: blocking 1 (libs/assistant-react/README.md §DOM-free entry)
Change rounds: 0

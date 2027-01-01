# Four more specs in shared and per-app sections

Status: done
Guides: agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/DECISIONS.md, agents/TESTING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/APP-ROLES.md
Flow: local

## Intent

`tasks/archive/specs-platform-shape.md` gave six specs one shared part, then `## Desktop and Web` and `## Mobile App`.
Four more state shared rules in desktop words, which the phone's assistant reads as its own help.
Two of them had no room under the 16 KB limit of a help topic.
The limit measured the source file, which no assistant reads whole once it has both app sections.

Done when:

- the limit holds for each topic as each app's assistant reads it;
- `SYNC.md`, `AI-PROVIDERS.md`, `ASSISTANT-CONVERSATION-LIST.md`, and `ASSISTANT-MESSAGES.md` have the shape that
  `agents/FUNCTIONAL-SPECIFICATIONS.md` (§Shape) describes, and no app behaves differently;
- every rule of the old text is still stated, and each one whose reach changed was checked against the code;
- `bun run check:changed` passes.

## Scope

In:

- The size check in `tools/docs.test.ts`, and its line in `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`.
- The four specs, and the pointers in other specs, help topics, and code comments that the moves leave wrong.
- The phone's message rules in `ASSISTANT-CONVERSATIONS.md` (§Mobile App), which move to `ASSISTANT-MESSAGES.md`.

Out:

- Any change to an app. Where an app does not do what its spec says, the difference is recorded here.
- Every other spec: each takes the shape when its shared text next changes.

## Open questions

- [x] Is the limit lifted? — no: it bounds what one help read costs a run.
  It stays at 16 KB and measures each app's topic instead of the source file.

## Reach changes

Each line whose reach changed, and the code that shows it.
Headings are those of the specs at `833dde06b`.
Phone code is in `apps/mobile/src/`.

### `ASSISTANT-CONVERSATION-LIST.md`

Desktop code is in `libs/assistant-react/src/lib/ui/`.

To Desktop and Web:

- The sidebar, its empty state, "New Conversation" with its hotkey, and the AI route:
  `assistant-conversations-list.tsx`, `assistant-new-conversation-button.tsx`, `use-assistant-chat-hotkeys.ts`.
  The phone has a tab, says that the list is empty, and always offers the button (`components/conversations-list.tsx`).
- The conversation menu: `conversation-header-menu.tsx`; the phone's Clone and Delete are in the header
  (`app/conversation/[id]/index.tsx`).
- Where the app goes after a delete: the phone goes back to the list (`onDeleted` in the same file).
- The error in the confirmation popover: `delete-conversation-confirm-dialog.tsx`; the phone shows an alert
  (`components/delete-conversation.tsx`).

Made exact: desktop also deletes from the conversation menu, which the spec did not say.

### `ASSISTANT-MESSAGES.md`

To Desktop and Web:

- Enter and Submit, the mention list's keys, and the stop hotkey: `libs/ai-react/src/lib/ai-chat-prompt-input.tsx`,
  `use-assistant-chat-hotkeys.ts`; the phone has Send and Stop, and its multiline input does not submit
  (`components/assistant-chat.tsx`).
- Pasting and dropping files: `assistant-prompt-attachments.tsx`; the phone only picks them
  (`host/conversation-files.ts`).
- The mention chip: the phone shows `@` and the title (`components/prompt-mention-input.tsx`).
- What a click on a link does: the phone pushes the screen (`openAppLink` in `app/conversation/[id]/index.tsx`).

Made exact: a file with no type and no known extension that is not an image is skipped without an error however it is
attached, not only when dropped (`use-conversation-file-attach.ts`, which both apps use).
The phone's line said that every file of no accepted kind shows an error.

Moved here from `ASSISTANT-CONVERSATIONS.md` (§Mobile App): files, mentions, and links.
Dropped there, since the shared part says them: the reply and its status, when a message was sent, copy, revert, and the
order of rows, cards, and text.

### `AI-PROVIDERS.md`

Desktop code is in `libs/settings-react/src/lib/`.

To Desktop and Web:

- The add, edit, and allowlist dialogs, the row's buttons, and the add dialog opened from chat: `settings-ai.tsx`,
  `settings-ai-add-profile.tsx`, `settings-ai-profile-models.tsx`; the phone has a screen for each
  (`app/ai-profile/`), and a row opens the editor (`components/ai-profiles-list.tsx`).
- The confirmation that stays open on a failed delete: `settings-ai-delete-profile.tsx`; the phone's alert closes, and
  the editor shows the error (`components/edit-ai-profile.tsx`).
- The plain HTTP warning: `ai-providers/ai-profile-plain-http-warning.tsx`; the phone refuses the URL
  (`validateAIProfile` in `components/ai-profile-fields.tsx`) and notes it on a stored profile's row.
- The names of the desktop credential stores; the phone's are in Mobile App.

Shared, though worded for desktop: the masked key and its replacement, and the allowlist's modes, search, loading, and
retry (`components/ai-profile-fields.tsx`, `components/ai-profile-models.tsx`).

Left as it is: §Fetching promises a retry in the model picker, which the phone lacks (`components/model-picker.tsx`).
`tasks/BACKLOG.md` already has it, as `mobile-model-picker-retry`.

### `SYNC.md`

Desktop code is in `libs/settings-react/src/lib/sync/`.

To Desktop and Web:

- §Creating a Space: the phone has no such form (`components/sync-panel.tsx`, `components/join-space.tsx`).
- §First Run: the phone sets itself up without asking (`components/boot.tsx`).
- The dialogs: `settings-sync-join.tsx`, `settings-sync-invite.tsx`; the phone shows both in place.
- The name a device starts with: the computer's (`apps/electron/src/sync-ipc.ts`); the phone uses its model, or
  "iPhone" or "iPad" (`components/join-space.tsx`).
- The checkboxes for related devices: `settings-sync-devices.tsx`; the phone has switches
  (`components/sync-devices.tsx`).
- The title bar's indicator: `sync-indicator.tsx`; the phone has the tab's dot and the Sync row
  (`components/use-sync-indicator.ts`, `components/settings-list.tsx`).
- Syncing when the computer wakes or the network returns: `apps/electron/src/sync-ipc.ts`,
  `apps/electron-react/src/app/use-sync-engine.ts`; the phone asks for a sync only on return to the app
  (`components/boot.tsx`).

Shared, though worded for desktop:

- Plain http only to the same device: the engine's rule (`crates/koloda-sync/src/client.rs`).
- The limits of the device name when joining: `joinSchema` in `sync-forms.ts`, which the phone uses too.
- An open edit form takes synced values: `libs/ui/src/form-state.ts`, which the phone's editors use.

To Mobile App: everything about the phone under §Platform Availability.
Its pointers to the shared sections are dropped, since those now hold for the phone as written.

## Outcome

Four more specs now say first what holds in every app, then what only desktop and web do, then what only the phone
does: `SYNC.md`, `AI-PROVIDERS.md`, `ASSISTANT-CONVERSATION-LIST.md`, and `ASSISTANT-MESSAGES.md`.
No app behaves differently.

- The 16 KB limit of a help topic measures what each app's assistant reads, not the source file.
- The phone's rules for files, mentions, and links moved from `ASSISTANT-CONVERSATIONS.md` to `ASSISTANT-MESSAGES.md`.
- Left for later, in `tasks/DEFERRED.md`: the phone's AI profile form shows some errors under a group of fields, where
  its spec says under the field.

Checks: `bun run check:changed` passed.
Nobody ran an app, and no app check waits, since no screen changed.

Spec: docs/specs/AI-PROVIDERS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/INTERFACE-SETTINGS.md, docs/specs/LEARNING-SETTINGS.md, docs/specs/MEDIA.md, docs/specs/SYNC.md
Review: blocking 1 (the shared part of `ASSISTANT-MESSAGES.md` named the review table, which the phone does not have), nit 4 (`SYNC.md` said twice that the device name starts as the computer's name; its shared part said that the name starts as the device's own; a stale pointer in a comment of `app-links.ts`; `ASSISTANT-CONVERSATIONS.md` sent "how messages show" to a section that does not say it), all fixed; out of scope 1 (the phone shows some errors of an AI profile under a group of fields, not under the field), deferred
Change rounds: 1

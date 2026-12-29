# Assistant map

Unexpected routes in assistant chat. Behavior is in the specs, boundaries and seams in the package READMEs.

Stream execution, AbortControllers, one run per conversation, and save scheduling live in `@koloda/assistant`,
not in `libs/assistant-react`'s `runs/` (`libs/assistant-react/README.md` (§Dispatch)).
A host without a DOM imports `@koloda/assistant-react/engine`, and what that entry loads stays DOM-free.

## Task routing

| Task | Also touches |
|------|--------------|
| Conversation list, create, name, unread | `docs/specs/ASSISTANT-CONVERSATION-LIST.md`; titles are computed in `libs/ai` `conversations.ts` |
| Streaming, run lifecycle, retry | `docs/specs/ASSISTANT-CONVERSATIONS.md`; `@koloda/assistant` and `runs/prepare-run-request.ts` |
| Revert | `docs/specs/ASSISTANT-MESSAGES.md` (§Reverting the Conversation) |
| Data access (chat tools) | `docs/specs/ASSISTANT-DATA-ACCESS.md`; a binder in each of web, Electron, and phone |
| How tool calls show | `docs/specs/ASSISTANT-TOOL-ACTIVITY.md`; the phone's `run-activity.tsx` |
| Assistant help (`read_help_topic`) | `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`; `bun run gen:help` |
| Changing settings, and Undo (`change_settings`) | `docs/specs/ASSISTANT-SETTINGS-CHANGES.md`; each host's `AIRuntime.subscribeSettingsSaved` and shell |
| Prompt template, temperature | `docs/specs/ASSISTANT-SETTINGS.md`; Rust twin `crates/koloda/src/domain/settings_ai.rs` |
| Profile, model, parameters | `docs/specs/ASSISTANT-AI-PROFILE-STATE.md` |
| Card proposals | `docs/specs/ASSISTANT-CARD-GENERATION.md`; `libs/ai` `assistant-tools.ts`, then `applyProposeCardsToRun` |
| Persistence, restore | `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Persistence, §Restore); Electron `window-close-coordinator.ts` |

## Do not reintroduce

- No `getChatStreamGenerator`, `getStreamGenerator`, or mutable transport slot.
  See `libs/ai/README.md` (§AIRuntime) and `libs/assistant/README.md`.
- Accept `engine.dispatch` before `submitTurn`.
  See `libs/assistant/README.md` (§Command ingress and duplicate runs).
- No `resolveDataAccess` and no submit-time data-access injection.
  See `libs/ai/README.md`.
- Keep the three store dispatch helpers.
  See `libs/assistant-react/README.md` (§Dispatch).
- No god `useAssistantChat`.
  See `libs/assistant-react/README.md` (§Composition).
- `@koloda/assistant-react` and `@koloda/ai-react` do not import `@koloda/app-react` or `@koloda/settings-react`.
- No serial queue per conversation.
  Runs are exclusive per conversation, so the queue never held two entries.
  See `libs/assistant/README.md` (§Command ingress and duplicate runs).

## Weighed and not taken

Designs an architecture review proposed and the project declined, with the reason for each.

- Terminal status only through engine events.
  The UI would stop writing `cancelRun` and the shell `interruptRun`; the engine would end every run.
  Not taken: the duplicate writes are harmless.
  The reducer ignores a terminal event for a run that is not streaming.
  Reopen it when a change to cancel or shutdown is already planned.
- Dirty derived from `conversationsAtom` identity.
  The persistence host would diff the store instead of counting `touch` calls.
  Not taken: the explicit touches and the three dispatch helpers work.
  The engine path already touches only when an event changed the entry.
- One `WeakMap` from store to the engine, persistence host, write adapter, and add-deck invalidator.
  Not taken: the four module slots and their test resets work as they are; merging them changes no behavior.

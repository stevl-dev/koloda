# Conversation list reads a summary, not every state

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/RUST.md, crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

The assistant's conversation list stops loading every conversation's full saved state.
Each host reads only what a list row shows: id, title, timestamps, whether the conversation has a turn,
and whether it is unread.
The list looks and behaves exactly as it does now; only its cost changes.

Done when the list query on web, desktop, and mobile selects no `state`,
and the draft and unread indicators match today's for new and existing conversations.

Scheduled from the `tasks/DEFERRED.md` entry under `## Repository`, read at `95f88710`:
"Risk, Later: the conversation list query loads every conversation's full state on both hosts."
Its evidence, restated:

- Web selects and parses `state` for every row to derive `hasTurns` and `isUnread`
  (`libs/db-sqlite/src/lib/conversations.ts`, `getConversations`; `CONVERSATION_SELECT` in `columns.ts`).
- Desktop and mobile get every full row from `koloda-host`'s `get_conversations`
  (`crates/koloda/src/repo/conversations.rs`) and derive both in the renderer with `toConversationListItem`
  (`apps/electron-react/src/app/queries.ts`, `apps/mobile/src/host/queries.ts`).
- The list refetches on each new conversation's first save, each clone, each delete, and on refocus after the stale
  time, so its cost grows with all chat history.
- Source: `tasks/archive/assistant-conversation-list-audit.md`, finding 10, deferred by its question 3
  because no cost was measured, and because a summary column should cover `hasTurns` and `isUnread` at once,
  with a schema change on both hosts.

## Scope

In:

- A migration adding the summary to `conversations`, and its backfill for existing rows.
- The save path writing the summary on every conversation write, on all three hosts.
- The list query on all three hosts reading the summary instead of `state`.

Out:

- Any change to what the list shows or when it refetches (`docs/specs/ASSISTANT-CONVERSATION-LIST.md`).
- Paging or limiting the list.
- Syncing conversations; they stay device-local (`docs/decisions/STORAGE-BUCKETS.md`).

## Open questions

- [ ] 1. Measure first? The finding was deferred for lack of a measured cost.
  Measure the list query's time and payload with a few hundred realistic conversations on web and desktop,
  and stop if it is negligible? — open
- [ ] 2. Who computes the summary? Rust must not parse `state` (INVARIANT in `libs/app/src/lib/conversations.ts`).
  Proposal: the TS save path computes `hasTurns` and `isUnread` with the existing `conversationHasTurns` and
  `conversationIsUnread`, `SetConversationData` carries them, and each repo stores them as given. — open
- [ ] 3. Existing rows: backfill in the migration with SQLite JSON functions, backfill once from TS on first read,
  or nullable columns with the list falling back to parsing `state` for a `NULL` row? — open
- [ ] 4. Two boolean columns, or one JSON `summary` column? — open
- [ ] 5. Flow: `local` (the default) or `remote`? — open

## Plan

Written once the open questions are answered.

# A conversation's latest run does not depend on the order of `runs`

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, agents/DB.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md
Flow: local

## Intent

On desktop and mobile, the assistant picks the right "latest run" for a conversation saved before a reload:
the unread dot, marking a conversation read when it opens, the error panel, and clone all agree with
`docs/specs/ASSISTANT-CONVERSATION-LIST.md` (§Unread Status) and `docs/specs/ASSISTANT-CONVERSATIONS.md`.

Done when a conversation whose runs were saved out of start order shows the same unread state, marks the same run
read, and shows the same error panel as it did before it was saved, on every host,
and existing rows' `is_unread` column agrees with that rule.

Scheduled from the `tasks/DEFERRED.md` entry under `## crates/koloda`, read at `0d76d073`:
"Handoff: keep the order of a conversation's `runs` when desktop and mobile save it."
Its evidence, restated:

- `crates/koloda/src/repo/conversations.rs` (`set_conversation`) stores `input.state.to_string()` from a
  `serde_json::Value`, and nothing enables `serde_json`'s `preserve_order`, so object keys are saved sorted.
  Reading a row back (`parse_json_column`) yields the same sorted order.
- Run ids are v4 UUIDs (`generateUUID`, `libs/app/src/lib/utility.ts`), so a saved row's last `runs` key is a
  random run, not the latest one.
- Source: `tasks/archive/conversation-list-summary.md`, deferred because it was found during that task and was
  outside its scope.

Found while scheduling, at `0d76d073`:

- The entry's "new saves are unaffected" holds only until a reload.
  After a reload the in-memory state carries the sorted keys, so every later save computes `is_unread` from them.
  Web is unaffected: `@koloda/db-sqlite` stores `JSON.stringify` text and reads it with `JSON.parse`.
- Five readers take the last key of `runs` as the latest run:
  - `conversationIsUnread` (`libs/app/src/lib/conversations.ts`), which fills the `is_unread` column on each save;
  - `unreadConversationIdsAtom` (`libs/assistant-react/src/lib/state/conversation-selectors.ts`);
  - the open-conversation atom that marks the latest run read (`conversation-store.ts`, `runIds[runIds.length - 1]`);
  - `findLatestErroredRun` (`conversation-run-helpers.ts`), which walks keys backwards;
  - `cloneConversationAtom` (`conversation-actions.ts`), which sets the clone's `lastReadRunId` to the last key.
- The `V20` backfill (`crates/koloda/src/migrations/V20__conversation_summary.sql`) takes the last key in stored text
  order, so desktop and mobile rows saved before `V20` got `is_unread` from a random run.
- Every run carries `startedAt` (`AssistantRun`, `conversation-types.ts`), persisted as an ISO string and required
  by the restore schema (`conversation-persistence-schema.ts`).

## Scope

In:

- One rule for "the latest run" that does not read key order, used by all five readers.
- A migration that recomputes `is_unread` for existing rows by that rule, and its parity test against
  `conversationIsUnread`.
- Removing the `tasks/DEFERRED.md` entry.

Out:

- Rewriting the stored `runs` order of existing rows.
- Changing what the conversation list, unread dot, or error panel show (the specs stay as they are).
- Editing `V20`: web records each applied file's SHA-256 and refuses a changed one (`agents/DB.md`).

## Open questions

- [x] 1. Does restore read the run order? — No.
  `normalizeRestoredConversation` and `toPersistedState`
  (`libs/assistant-react/src/lib/persistence/conversation-persistence.ts`) handle each run on its own;
  no restore step reads which run is last.
- [ ] 2. How is "the latest run" found? — open.
  Proposal: the run with the greatest `startedAt`; on a tie, the later key.
  It fixes rows already saved without touching their `state`.
  The other choice is the run of the last message that names one, but a run that failed before any reply still
  has its user message, and revert hides messages while their runs stay.
- [ ] 3. Enable `serde_json`'s `preserve_order` as well? — open.
  Proposal: no.
  Once no reader depends on key order, it changes nothing a user sees,
  and Cargo would switch it on for every crate built beside `koloda`, sync and server included.
- [ ] 4. Flow: `local` (the default) or `remote`? — open

## Plan

Written once the open questions are answered.

## Outcome

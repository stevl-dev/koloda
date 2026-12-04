# A conversation's latest run does not depend on the order of `runs`

Status: done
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
- [x] 2. How is "the latest run" found? — The run with the greatest `startedAt`; on a tie, the later key.
  It fixes rows already saved without touching their `state`.
  Not the run of the last message that names one: revert hides messages while their runs stay.
- [x] 3. Enable `serde_json`'s `preserve_order` as well? — No.
  Once no reader depends on key order, it changes nothing a user sees,
  and Cargo would switch it on for every crate built beside `koloda`, sync and server included.
- [x] 4. Flow: `local` or `remote`? — `local`.

## Plan

- [x] 1. Find a conversation's latest run by `startedAt`
  Goal: add `getLatestRunId(runs)` to `libs/app/src/lib/conversations.ts`, exported through the package entry.
  It returns the id of the run with the greatest `startedAt`; on a tie, the later key; `undefined` for no runs.
  `startedAt` is a `Date` in memory and an ISO string in a saved row; a missing or unparsable one sorts first.
  An `INVARIANT` comment says why key order is not used (desktop and mobile save `state` through `serde_json`,
  which sorts keys, and run ids are v4 UUIDs).
  Use it in `conversationIsUnread` (and fix its comment), `unreadConversationIdsAtom`
  (`conversation-selectors.ts`), the open-conversation mark-read in `conversation-store.ts`,
  `findLatestErroredRun` (the latest failed run with an error, by the same rule), and `cloneConversationAtom`'s
  `lastReadRunId` (`conversation-actions.ts`).
  Constraints: TS only; no change to what `state` stores or to the specs.
  Done when: `conversations.test.ts` covers the rule (keys out of start order, a tie, `Date` and string,
  missing `startedAt`), and the unread, clone, and errored-run tests each gain a case whose keys are out of start
  order; `@koloda/app` and `@koloda/assistant-react` tests and `bun run typecheck` pass.
  Commit: Find a conversation's latest run by start time, not key order
  Depends on: none

- [x] 2. Recompute `is_unread` for saved conversations
  Goal: add `crates/koloda/src/migrations/V21__conversation_unread_by_start.sql`, which recomputes `is_unread`
  for every row by item 1's rule: the `runs` entry with the greatest `$.startedAt`, ties to the later `json_each`
  id, compared with `$.lastReadRunId`.
  Point `conversation-summary-backfill.integration.test.ts` at `V21`'s statement for `is_unread`
  (`has_turns` stays `V20`'s), and add rows whose keys are out of start order, a tie, and a missing `startedAt`.
  `migrate.integration.test.ts` checked that a returning visitor's schema lacked the newest file;
  a data-only file breaks that, so it checks the recorded names instead.
  Remove the `tasks/DEFERRED.md` entry under `## crates/koloda`, and its heading.
  Constraints: SQL both engines run (SQLite 3.44); do not edit `V20`; no schema change, so no inventory update.
  Done when: the backfill parity test passes, `cargo test -p koloda` passes, and `bun run check:docs` passes.
  Commit: Recompute saved conversations' unread state by run start time
  Depends on: 1

## Outcome

On every host, a conversation's latest run is the one that started last, whatever the order of `runs` keys.
The unread dot, marking a conversation read when it opens, the error panel, and clone all use that rule.

- `getLatestRunId` in `@koloda/app` holds the rule; a tie goes to the later key, and a missing or unparsable
  `startedAt` counts as earliest.
- `V21__conversation_unread_by_start.sql` recomputes `is_unread` for saved rows by the same rule.
  The parity test runs V20, then V21, against `conversationIsUnread` over 20 states.
  It showed that `json_type` fails on a run stored as a bare string, so the ordering uses a nested `CASE`.
- `migrate.integration.test.ts` assumed the newest file changes the schema; V21 changes only data,
  so it checks the recorded names instead.
- `serde_json`'s `preserve_order` stays off: no reader depends on key order any more.
- `V20`'s comment still says the latest run is the last key; applied files cannot change, so `V21`'s comment
  corrects it.

Spec: none — the specs already say "most recent run"; the code now matches them on desktop and mobile.
Review: not run
Change rounds: 0

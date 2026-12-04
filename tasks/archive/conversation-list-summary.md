# Conversation list reads a summary, not every state

Status: done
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

- A migration adding the summary to `conversations`, its backfill for existing rows, and the list's covering index.
- The save path writing the summary on every conversation write, on all three hosts.
- The list query on all three hosts reading the summary instead of `state`.

Out:

- Any change to what the list shows or when it refetches (`docs/specs/ASSISTANT-CONVERSATION-LIST.md`).
- Paging or limiting the list.
- Syncing conversations; they stay device-local (`docs/decisions/STORAGE-BUCKETS.md`).

## Open questions

- [x] 1. Measure first? The finding was deferred for lack of a measured cost.
  Measure the list query's time and payload with a few hundred realistic conversations on web and desktop,
  and stop if it is negligible? — yes, measure first, with a throwaway script and no app launch (human, 2026-12-04).
  Measured at `95f88710` with 300 synthetic conversations holding 7.8 MB of `state` in all
  (60% with 3 runs, 30% with 10, 10% with 30 and long replies), each query run 7 times, medians:
  - Web (`db-sqlite`, its vitest IndexedDB VFS): the list query takes 214 ms.
    Selecting every column but `state` still takes 186 ms: `created_at` and `updated_at` sit after `state` in each
    row, so SQLite walks the state's overflow pages to reach them, and columns added later sit after it too.
    With a covering index on `(updated_at DESC, created_at DESC, id, title)` it takes 1.4 ms.
  - Desktop (`koloda` repo, file database, optimized build): `get_conversations` takes 13.6 ms and serializing its
    result 10.5 ms, for 7.7 MB that then crosses the addon and IPC and is walked in the renderer; those last steps
    need the app and were not measured.
    The same covering-index query takes 0.07 ms.
  - The cost grows with all chat history and is paid on every list refetch, so the task goes ahead.
- [x] 2. Who computes the summary? Rust must not parse `state` (INVARIANT in `libs/app/src/lib/conversations.ts`).
  Proposal: the TS save path computes `hasTurns` and `isUnread` with the existing `conversationHasTurns` and
  `conversationIsUnread`, `SetConversationData` carries them, and each repo stores them as given.
  — the TS save path computes them (human, 2026-12-04).
- [x] 3. Existing rows: backfill in the migration with SQLite JSON functions, backfill once from TS on first read,
  or nullable columns with the list falling back to parsing `state` for a `NULL` row?
  — an `UPDATE` in the migration with SQLite JSON functions, which 3.44 has, plus a test that it agrees with the
  TS rule; no runtime fallback (human, 2026-12-04).
- [x] 4. Two boolean columns, or one JSON `summary` column? — two `0/1` columns, `has_turns` and `is_unread`
  (human, 2026-12-04).
- [x] 5. Flow: `local` (the default) or `remote`? — `local`, the default.
- [x] 6. The measurement shows the summary columns help only with a covering index over the list's columns.
  Add one index on `(updated_at DESC, created_at DESC, id, title, has_turns, is_unread)` in the same migration?
  — yes, in the same migration (human, 2026-12-04).

## Plan

Facts the items rely on, read at `95f88710`:

- The newest migration is `crates/koloda/src/migrations/V19__conversation_attachments.sql`;
  both hosts apply that series (`agents/DB.md`), and `schema-inventory.json` beside it snapshots the schema
  (`crates/koloda/tests/integration/schema_inventory_tests.rs` and its web twin check it).
- `conversations` is `(id, state, title, updated_at, created_at)` with `conversations_updated_at_idx` on
  `(updated_at, created_at)` (`V1__init.sql`).
- Every conversation write goes through `buildWriteConversation` in
  `libs/assistant-react/src/lib/persistence/conversation-write-adapter.ts`, which builds `SetConversationData`
  (`libs/app/src/lib/conversations.ts`); the Rust twin is `SetConversationInput`
  (`crates/koloda/src/domain/conversations.rs`), reached through `koloda-host`'s `set_conversation`.
- `conversationHasTurns` and `conversationIsUnread` (`libs/app/src/lib/conversations.ts`) are the rules;
  `toConversationListItem` applies them to a full row on every list read on all three hosts.
- `crates/koloda/tests/repo-cases/conversations.json` holds the list cases both repos run.

- [x] 1. Add the conversation summary columns and the list's covering index
  Goal: The `conversations` table holds whether each conversation has a turn and whether it is unread,
  filled in for existing rows, and an index the list can be read from alone.
  - Add `crates/koloda/src/migrations/V20__conversation_summary.sql`:
    - `has_turns` and `is_unread`, `integer NOT NULL DEFAULT 0`.
    - One `UPDATE` that sets both from `state` with SQLite JSON functions, matching `conversationHasTurns` and
      `conversationIsUnread` exactly: a state that is not a valid JSON object gets `0` for both;
      `has_turns` is `1` when `messages` is a non-empty array, else when `runs` is an object with a key;
      `is_unread` is `1` when `runs` is an object whose last key in document order (`json_each` ordered by `id`)
      is not `lastReadRunId`.
      Only functions SQLite 3.44 has.
    - Drop `conversations_updated_at_idx`; create `conversations_list_idx` on
      `(updated_at, created_at, id, title, has_turns, is_unread)`, with `IF NOT EXISTS`.
  - Refresh `schema-inventory.json` and touch `crates/koloda/src/migrations/mod.rs` (`agents/DB.md`, step 2).
  - A `@koloda/db-sqlite` test checks the backfill against the TS rules on the web engine (SQLite 3.44):
    it writes rows with a set of states straight into the table with both columns wrong, runs the migration's
    `UPDATE`, and expects each row's columns to equal `conversationHasTurns` and `conversationIsUnread`
    of its state.
    States: no runs and no messages; messages only; an empty `runs` object; `runs` as an array;
    the last run read; an earlier run read; `lastReadRunId` missing; a non-object state (`null`, a string);
    text that is not JSON.
  Constraints: no repo or type change; the list still reads `state`.
  Done when: the backfill test passes; `cargo test -p koloda` (schema inventory, migrations) and the
  `@koloda/db-sqlite` suite pass; `bun run check:push` passes.
  Commit: Add conversation summary columns and a covering list index
  Depends on: none

- [x] 2. Write the conversation summary on every save
  Goal: Each conversation save stores `has_turns` and `is_unread` as the TS rules compute them.
  - `SetConversationData` and `SetConversationInput` gain required `hasTurns` and `isUnread`
    (`has_turns`, `is_unread` in Rust, serialized camelCase as the struct's other fields are).
    Run `bun run gen:host-types`.
  - `buildWriteConversation` sets both with `conversationHasTurns` and `conversationIsUnread` of the state it saves.
  - Both repos store them in the insert and the upsert (`libs/db-sqlite/src/lib/conversations.ts`,
    `crates/koloda/src/repo/conversations.rs`); Rust stores them as given and still never reads `state`.
  - Every other `SetConversationData` builder passes them: the repo-case seed default in
    `crates/koloda/tests/repo-cases/defaults.json`, the design-system queries, and tests.
  Constraints: the list still reads `state`; no read changes.
  Done when: a write-adapter test shows a save stores the summary of the state it saves (a draft, a read run,
  an unread run); an integration test on each repo shows the insert stores the given summary and the upsert
  replaces it (a repo case cannot read it back until item 3's list does); `bun run check:push` passes.
  Commit: Save the conversation summary with each conversation
  Depends on: 1

- [x] 3. Read the conversation list from its summary
  Goal: The list query on web, desktop, and mobile reads id, title, timestamps, and the summary columns from the
  covering index, and never `state`.
  - Rust: a `ConversationListItem` domain type (`id`, `title`, `created_at`, `updated_at`, `has_turns`,
    `is_unread`); `get_conversations` selects those columns and returns it; `koloda-host`'s `get_conversations`
    result changes with it; run `bun run gen:host-types`.
  - `@koloda/db-sqlite` `getConversations` selects the same columns and parses `conversationListItemSchema`.
  - Desktop (`apps/electron-react/src/app/queries.ts`) and mobile (`apps/mobile/src/host/queries.ts`) return the
    command's rows as they are; drop `toConversationListItem` if nothing else calls it.
    Remove or rewrite the INVARIANT comments that say the renderer derives `hasTurns`.
  - `conversations.json` list cases expect `hasTurns` and `isUnread`, seeded through the save.
  - A test on each repo asserts with `EXPLAIN QUERY PLAN` that the list query uses `conversations_list_idx`
    as a covering index.
  - Remove the `tasks/DEFERRED.md` entry under `## Repository` this task resolves.
  Constraints: what the list shows and when it refetches do not change.
  Done when: repo cases pass on both hosts; the query-plan tests pass; the list tests in `@koloda/assistant-react`,
  `apps/electron-react`, and `apps/mobile` pass; `bun run check:push` passes.
  Commit: Read the conversation list from its summary columns
  Depends on: 2

## Outcome

The conversation list on web, desktop, and mobile reads `id`, `title`, the timestamps, `has_turns`, and `is_unread`
from `conversations_list_idx` alone, and never reads a conversation's `state`.

- `V20__conversation_summary.sql` adds both columns, fills them for existing rows with SQLite JSON functions, and
  replaces `conversations_updated_at_idx` with the covering `conversations_list_idx`.
  A web-engine test checks the backfill against `conversationHasTurns` and `conversationIsUnread` over 12 states;
  it caught `=` carrying NULL into the NOT NULL columns, so the migration uses `IS`.
- The save path computes the summary in TS; both repos store it as given, and Rust still never reads `state`.
- Rust's `get_conversations` returns a new `ConversationListItem`; desktop and mobile pass the rows through.
  `toConversationListItem` stays for the design-system app's sample conversations.
- Shared repo cases show the list returns the saved summary, not one read from `state`, and does not fail on a
  `state` that is not JSON; a query-plan test on each repo pins the covering index.
- Item 2's repo case became an integration test on each repo, since the summary cannot be read back until item 3.
- Self-review added one commit: a comment line without its tag.
- Found and left for later: desktop and mobile save `state` with sorted keys (`tasks/DEFERRED.md`).

Spec: none — the list shows and behaves as before; only its cost changed.
Review: not run
Change rounds: 0

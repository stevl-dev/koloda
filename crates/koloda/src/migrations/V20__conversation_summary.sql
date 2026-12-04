-- WHY: the conversation list reads only these columns, from `conversations_list_idx` alone, so a list refetch no
-- longer reads every conversation's `state`. The app computes both on each save
-- (`conversationHasTurns`, `conversationIsUnread` in `@koloda/app`); Rust stores them as given.
ALTER TABLE conversations ADD COLUMN has_turns integer NOT NULL DEFAULT 0;
ALTER TABLE conversations ADD COLUMN is_unread integer NOT NULL DEFAULT 0;

-- INVARIANT: the SQL twin of `conversationHasTurns` and `conversationIsUnread`, run once for rows saved before
-- the columns existed. `db-sqlite`'s `conversation-summary-backfill.integration.test.ts` checks it agrees with them.
-- The latest run is the last key of `runs` in the stored text's order, which `json_each` keeps in `id`.
-- That is the order `Object.keys` reads too, because run ids are UUIDs, never the integer-like keys JS reorders.
-- `IS` where a missing key makes `json_type` NULL, which `=` would carry into the NOT NULL columns.
UPDATE conversations SET
	has_turns = CASE
		WHEN json_valid(state) AND json_type(state) = 'object' THEN
			(json_type(state, '$.messages') IS 'array' AND json_array_length(state, '$.messages') > 0)
			OR (json_type(state, '$.runs') IS 'object' AND EXISTS (SELECT 1 FROM json_each(state, '$.runs')))
		ELSE 0
	END,
	is_unread = CASE
		WHEN json_valid(state) AND json_type(state) = 'object' AND json_type(state, '$.runs') = 'object'
			AND EXISTS (SELECT 1 FROM json_each(state, '$.runs')) THEN
			(SELECT key FROM json_each(state, '$.runs') ORDER BY id DESC LIMIT 1)
				IS NOT json_extract(state, '$.lastReadRunId')
		ELSE 0
	END;

DROP INDEX IF EXISTS conversations_updated_at_idx;
CREATE INDEX IF NOT EXISTS conversations_list_idx
	ON conversations(updated_at, created_at, id, title, has_turns, is_unread);

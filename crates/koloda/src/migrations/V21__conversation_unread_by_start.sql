-- WHY: V20 took a row's latest run as the last key of `runs`, but desktop and mobile save `state` through
-- `serde_json`, which sorts object keys, and run ids are v4 UUIDs, so their rows got `is_unread` from a random run.
-- This recomputes it with `getLatestRunId` in `@koloda/app`, which every later save uses.
--
-- INVARIANT: the SQL twin of `conversationIsUnread`. `db-sqlite`'s `conversation-summary-backfill.integration.test.ts`
-- checks it agrees with it. The latest run started last; a tie goes to the later key in the stored text's order,
-- which `json_each` keeps in `id`. A run that is not an object, a `startedAt` that is not text, and one `julianday`
-- cannot parse are NULL here, and NULL sorts last under DESC, as such a run counts as earliest in `getLatestRunId`.
-- WHY: nested CASE, because `json_type` fails on a run that is a bare string, and only CASE skips evaluating it.
UPDATE conversations SET
	is_unread = CASE
		WHEN json_valid(state) AND json_type(state) = 'object' AND json_type(state, '$.runs') = 'object'
			AND EXISTS (SELECT 1 FROM json_each(state, '$.runs')) THEN
			(SELECT key FROM json_each(state, '$.runs')
				ORDER BY
					CASE WHEN type = 'object' THEN
						CASE WHEN json_type(value, '$.startedAt') = 'text' THEN julianday(json_extract(value, '$.startedAt')) END
					END DESC,
					id DESC
				LIMIT 1)
				IS NOT json_extract(state, '$.lastReadRunId')
		ELSE 0
	END;

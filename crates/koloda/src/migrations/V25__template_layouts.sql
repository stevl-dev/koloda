-- WHY: a template holds a list of layouts, each with an id, a title, and its items, and its one old layout becomes
-- the first (docs/specs/TEMPLATES.md, Layout). The seed templates take the seed layout ids `@koloda/app` seeds, so
-- every device names them alike; any other layout gets a UUID v4 minted here. The title follows the interface
-- language, as a new template's default title does.
UPDATE templates
SET content = json_set(
	json_remove(content, '$.layout'),
	'$.layouts',
	json_array(json_object(
		'id', CASE id
			WHEN '01a08376-dc00-7003-8000-000000000300' THEN '01a08376-dc00-7009-8000-000000000900'
			WHEN '01a08376-dc00-7004-8000-000000000400' THEN '01a08376-dc00-700a-8000-000000000a00'
			ELSE lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4'
				|| substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + abs(random()) % 4, 1)
				|| substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
		END,
		'title', CASE (SELECT json_extract(s.content, '$.language') FROM settings s WHERE s.name = 'interface')
			WHEN 'ru' THEN 'Карточка 1'
			ELSE 'Card 1'
		END,
		'items', json(json_extract(content, '$.layout'))
	))
)
WHERE json_type(content, '$.layout') = 'array';

-- WHY: template and card payloads change in place at schema 1 while the project is pre-release, so no file may stay
-- in a space whose envelopes carry the old shapes (crates/koloda-sync-proto/PROTOCOL.md, Rulings). Emptying the
-- sync tables leaves the file in no space, as before it first synced; its token is left behind unused.
DELETE FROM sync_state;
DELETE FROM sync_enrolling;
DELETE FROM sync_stamps;
DELETE FROM sync_origins;
DELETE FROM sync_outbox;
DELETE FROM sync_cohorts;
DELETE FROM sync_tombstones;
DELETE FROM sync_held;
DELETE FROM sync_attachment_queue;
DELETE FROM sync_heal_cutoffs;

-- WHY: an entry holds the content its cards study, and each card is the entry studied through one template layout
-- (docs/specs/ENTRIES.md). Every card becomes an entry under the card's own id, holding its deck, template, content,
-- and timestamps, and stays its one card, on its template's first layout. A card keeps `deck_id`, fixed and equal to
-- its entry's, so lesson, table, and statistics reads keep filtering by deck.
CREATE TABLE IF NOT EXISTS entries (
	id text PRIMARY KEY NOT NULL,
	deck_id text NOT NULL,
	template_id text NOT NULL,
	source_id text,
	content text NOT NULL,
	created_at integer NOT NULL,
	updated_at integer,
	FOREIGN KEY (deck_id) REFERENCES decks(id) ON UPDATE NO ACTION ON DELETE NO ACTION,
	FOREIGN KEY (template_id) REFERENCES templates(id) ON UPDATE NO ACTION ON DELETE NO ACTION
);
CREATE INDEX IF NOT EXISTS entries_deck_id_idx ON entries(deck_id);
CREATE INDEX IF NOT EXISTS entries_template_id_idx ON entries(template_id);
CREATE INDEX IF NOT EXISTS entries_source_id_idx ON entries(source_id);

INSERT INTO entries (id, deck_id, template_id, source_id, content, created_at, updated_at)
SELECT id, deck_id, template_id, NULL, content, created_at, updated_at FROM cards;

CREATE TABLE cards_v26 (
	id text PRIMARY KEY NOT NULL,
	entry_id text NOT NULL,
	deck_id text NOT NULL,
	layout_id text NOT NULL,
	state integer DEFAULT 0,
	due_at integer,
	stability real DEFAULT 0,
	stability_fast real DEFAULT 0,
	difficulty real DEFAULT 0,
	scheduled_days real DEFAULT 0,
	learning_steps integer DEFAULT 0,
	reps integer DEFAULT 0,
	lapses integer DEFAULT 0,
	last_reviewed_at integer,
	created_at integer NOT NULL,
	FOREIGN KEY (entry_id) REFERENCES entries(id) ON UPDATE NO ACTION ON DELETE NO ACTION,
	FOREIGN KEY (deck_id) REFERENCES decks(id) ON UPDATE NO ACTION ON DELETE NO ACTION
);

INSERT INTO cards_v26 (id, entry_id, deck_id, layout_id, state, due_at, stability, stability_fast, difficulty,
	scheduled_days, learning_steps, reps, lapses, last_reviewed_at, created_at)
SELECT c.id, c.id, c.deck_id, json_extract(t.content, '$.layouts[0].id'), c.state, c.due_at, c.stability,
	c.stability_fast, c.difficulty, c.scheduled_days, c.learning_steps, c.reps, c.lapses, c.last_reviewed_at,
	c.created_at
FROM cards c JOIN templates t ON t.id = c.template_id;

-- WORKAROUND: migrations run with foreign keys on, and a pragma cannot turn them off inside the migration's
-- transaction. Dropping `cards` while `reviews` references it fails, so the reviews wait in a copy with no
-- constraints while `cards` is replaced, and come back into a `reviews` table built as V1 built it.
CREATE TABLE reviews_v26 AS SELECT * FROM reviews;
DROP TABLE reviews;
DROP TABLE cards;
ALTER TABLE cards_v26 RENAME TO cards;
CREATE INDEX IF NOT EXISTS cards_due_at_idx ON cards (due_at);
CREATE INDEX IF NOT EXISTS cards_deck_id_idx ON cards(deck_id);
CREATE INDEX IF NOT EXISTS cards_entry_id_idx ON cards(entry_id);

CREATE TABLE IF NOT EXISTS reviews (
	id text PRIMARY KEY NOT NULL,
	card_id text NOT NULL,
	state integer DEFAULT 0 NOT NULL,
	rating integer DEFAULT 0 NOT NULL,
	due_at integer NOT NULL,
	last_reviewed_at integer,
	reviewed_at integer NOT NULL,
	stability real DEFAULT 0 NOT NULL,
	stability_fast real DEFAULT 0 NOT NULL,
	difficulty real DEFAULT 0 NOT NULL,
	scheduled_days real DEFAULT 0 NOT NULL,
	learning_steps integer DEFAULT 0 NOT NULL,
	is_ignored integer DEFAULT 0 NOT NULL,
	created_at integer NOT NULL,
	time integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (card_id) REFERENCES cards(id) ON UPDATE NO ACTION ON DELETE NO ACTION
);
INSERT INTO reviews (id, card_id, state, rating, due_at, last_reviewed_at, reviewed_at, stability, stability_fast,
	difficulty, scheduled_days, learning_steps, is_ignored, created_at, time)
SELECT id, card_id, state, rating, due_at, last_reviewed_at, reviewed_at, stability, stability_fast, difficulty,
	scheduled_days, learning_steps, is_ignored, created_at, time
FROM reviews_v26;
DROP TABLE reviews_v26;
CREATE INDEX IF NOT EXISTS reviews_card_id_idx ON reviews(card_id);
CREATE INDEX IF NOT EXISTS reviews_created_at_idx ON reviews(created_at);

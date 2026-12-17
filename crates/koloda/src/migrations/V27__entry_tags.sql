-- WHY: an entry's tags are a JSON array of names, shared by all its cards.
ALTER TABLE entries ADD COLUMN tags text NOT NULL DEFAULT '[]';

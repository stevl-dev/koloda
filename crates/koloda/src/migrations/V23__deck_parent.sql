-- WHY: no foreign key. Two devices can each make a valid move that together form a cycle, and a parent can be
-- deleted on one device while another moves a deck under it, so stored parents may name a missing deck or loop.
-- Reads resolve both (`DECK_TREE_CTES` in crates/koloda/src/repo/decks.rs and libs/db-sqlite/src/lib/decks.ts).
ALTER TABLE decks ADD COLUMN parent_id text;
CREATE INDEX IF NOT EXISTS decks_parent_id_idx ON decks (parent_id);

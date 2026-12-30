-- WHY: a cloze layout makes one card per cloze number of an entry; 0 is the card of a layout that is not cloze.
ALTER TABLE cards ADD COLUMN cloze_number integer NOT NULL DEFAULT 0;

-- WHY: cards.create and the template structure changed in place at schema 1, so every file leaves its sync space
-- (PROTOCOL.md Rulings 27).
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

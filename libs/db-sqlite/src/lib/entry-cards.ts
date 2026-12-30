import { mintedUuidv7 } from "@koloda/app";
import { entryContentSchema, getEntryCards } from "@koloda/srs";
import type { EntryCard, TemplateLayout } from "@koloda/srs";
import { z } from "zod";
import type { DB } from "./db";
import { parseRows } from "./parse-rows";

// The cards an entry's layouts make. Twin of the card-making half of Rust `repo/entries.rs`. Apart from `entries.ts` so
// a template save can create cards without the template and entry modules importing each other.

/** Creates a New card for each of `newCards` that the entry does not have yet; returns how many it created. */
export async function createCards(tx: DB, entryId: string, deckId: string, newCards: EntryCard[], now: number) {
  let created = 0;
  for (const [position, { layout, clozeNumber }] of newCards.entries()) {
    const existing = await tx.get(
      `SELECT 1 AS found FROM cards WHERE entry_id = ? AND layout_id = ? AND cloze_number = ?`,
      [entryId, layout.id, clozeNumber],
    );
    if (existing) continue;
    // WHY: as on the native hosts, where the id does not sort by age: each card of one write is a millisecond younger
    // than the one before, so lists and lessons keep them in layout and cloze-number order.
    await tx.run(
      `INSERT INTO cards (id, entry_id, deck_id, layout_id, state, due_at, stability, stability_fast, difficulty,
                          scheduled_days, learning_steps, reps, lapses, last_reviewed_at, created_at, cloze_number)
       VALUES (?, ?, ?, ?, 0, NULL, 0, 0, 0, 0, 0, 0, 0, NULL, ?, ?)`,
      [mintedUuidv7(), entryId, deckId, layout.id, now + position, clozeNumber],
    );
    created += 1;
  }
  return created;
}

const entryContentRowSchema = z.object({ id: z.string(), deckId: z.string(), content: entryContentSchema });
const cardKeyRowSchema = z.object({ layoutId: z.string(), clozeNumber: z.number() });

/** An entry of a template, with the cards its content makes that it does not have. */
type MissingCards = { entryId: string; deckId: string; cards: EntryCard[] };

/**
 * The cards the template's entries lack (ENTRIES.md §Cards of an Entry). Entries come oldest first, so cards created
 * from the list keep that order. Twin of Rust `missing_template_cards`.
 */
export async function getMissingTemplateCards(db: DB, templateId: string, layouts: TemplateLayout[]) {
  const entries = parseRows(
    entryContentRowSchema,
    await db.all(`SELECT id, deck_id AS deckId, content FROM entries WHERE template_id = ? ORDER BY created_at, id`, [
      templateId,
    ]),
  );
  const missing: MissingCards[] = [];
  for (const entry of entries) {
    const existing = parseRows(
      cardKeyRowSchema,
      await db.all(`SELECT layout_id AS layoutId, cloze_number AS clozeNumber FROM cards WHERE entry_id = ?`, [
        entry.id,
      ]),
    );
    const cards = getEntryCards(layouts, entry.content).filter(
      ({ layout, clozeNumber }) =>
        !existing.some((card) => card.layoutId === layout.id && card.clozeNumber === clozeNumber),
    );
    if (cards.length > 0) missing.push({ entryId: entry.id, deckId: entry.deckId, cards });
  }
  return missing;
}

/** Creates the cards the template's entries lack, inside the caller's transaction; returns how many it created. */
export async function createTemplateCards(tx: DB, templateId: string, layouts: TemplateLayout[], now: number) {
  let created = 0;
  for (const entry of await getMissingTemplateCards(tx, templateId, layouts)) {
    created += await createCards(tx, entry.entryId, entry.deckId, entry.cards, now);
  }
  return created;
}

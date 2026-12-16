import { mintedUuidv7 } from "@koloda/app";
import { entryContentSchema, getCardLayouts } from "@koloda/srs";
import type { TemplateLayout } from "@koloda/srs";
import { z } from "zod";
import type { DB } from "./db";
import { parseRows } from "./parse-rows";

// The cards an entry's layouts make. Twin of the card-making half of Rust `repo/entries.rs`. Apart from `entries.ts` so
// a template save can create cards without the template and entry modules importing each other.

/** Creates a New card for each of `layouts` that the entry has no card of yet; returns how many it created. */
export async function createCards(tx: DB, entryId: string, deckId: string, layouts: TemplateLayout[], now: number) {
  let created = 0;
  for (const layout of layouts) {
    const existing = await tx.get(`SELECT 1 AS found FROM cards WHERE entry_id = ? AND layout_id = ?`, [
      entryId,
      layout.id,
    ]);
    if (existing) continue;
    await tx.run(
      `INSERT INTO cards (id, entry_id, deck_id, layout_id, state, due_at, stability, stability_fast, difficulty,
                          scheduled_days, learning_steps, reps, lapses, last_reviewed_at, created_at)
       VALUES (?, ?, ?, ?, 0, NULL, 0, 0, 0, 0, 0, 0, 0, NULL, ?)`,
      [mintedUuidv7(), entryId, deckId, layout.id, now],
    );
    created += 1;
  }
  return created;
}

const entryContentRowSchema = z.object({ id: z.string(), deckId: z.string(), content: entryContentSchema });
const cardLayoutRowSchema = z.object({ layoutId: z.string() });

/** An entry of a template, with the layouts that show something of it and have no card of it yet. */
type MissingCards = { entryId: string; deckId: string; layouts: TemplateLayout[] };

/**
 * The cards the template's entries lack: one for each layout that shows something of an entry and has no card of it
 * (ENTRIES.md §Cards of an Entry). Entries come oldest first, so cards created from the list keep that order.
 * Twin of Rust `missing_template_cards`.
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
      cardLayoutRowSchema,
      await db.all(`SELECT layout_id AS layoutId FROM cards WHERE entry_id = ?`, [entry.id]),
    );
    const shown = getCardLayouts(layouts, entry.content).filter(
      (layout) => !existing.some(({ layoutId }) => layoutId === layout.id),
    );
    if (shown.length > 0) missing.push({ entryId: entry.id, deckId: entry.deckId, layouts: shown });
  }
  return missing;
}

/** Creates the cards the template's entries lack, inside the caller's transaction; returns how many it created. */
export async function createTemplateCards(tx: DB, templateId: string, layouts: TemplateLayout[], now: number) {
  let created = 0;
  for (const entry of await getMissingTemplateCards(tx, templateId, layouts)) {
    created += await createCards(tx, entry.entryId, entry.deckId, entry.layouts, now);
  }
  return created;
}

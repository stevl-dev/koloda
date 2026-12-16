import { AppError, isAppError, mintedUuidv7, throwKnownError } from "@koloda/app";
import { entryRowSchema, getCardLayouts, getInsertEntrySchema, getUpdateEntrySchema } from "@koloda/srs";
import type {
  DeleteEntriesData,
  Entry,
  EntryContent,
  InsertEntriesItemError,
  InsertEntriesResponse,
  InsertEntryData,
  Template,
  TemplateLayout,
  UpdateEntryData,
} from "@koloda/srs";
import { ZodError } from "zod";
import { ENTRY_SELECT } from "./columns";
import { getDeck, getDecks } from "./decks";
import type { DB } from "./db";
import { parseRow, parseRowOrUndefined } from "./parse-rows";
import { nowMs, placeholders } from "./sql";
import { getTemplate, getTemplatesByIds } from "./templates";

// Entry SQL. Twin of Rust `repo/entries.rs`: an entry holds the content its cards study, and adding or editing one
// creates the card of every layout that shows something (ENTRIES.md).

export async function getEntry(db: DB, id: Entry["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ? LIMIT 1`, [id]);
    return parseRowOrUndefined(entryRowSchema, result);
  });
}

/** Creates a New card for each of `layouts` that the entry has no card of yet; returns how many it created. */
async function createCards(tx: DB, entryId: string, deckId: string, layouts: TemplateLayout[], now: number) {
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

async function insertEntry(db: DB, data: InsertEntryData, template: Template) {
  const validated = getInsertEntrySchema(template).parse(data);
  const content = validated.content as EntryContent;
  const id = mintedUuidv7();
  const now = nowMs();
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO entries (id, deck_id, template_id, source_id, content, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      [id, validated.deckId, validated.templateId, validated.sourceId ?? null, JSON.stringify(content), now],
    );
    await createCards(tx, id, validated.deckId, getCardLayouts(template.content.layouts, content), now);
  });
  const entry = await getEntry(db, id);
  if (!entry) throw new Error("no row returned");
  return entry;
}

export async function addEntry(db: DB, data: InsertEntryData) {
  return throwKnownError("db.add", async () => {
    const deck = await getDeck(db, data.deckId);
    if (!deck) throw new AppError("not-found.entries.add.deck", `Deck id: ${data.deckId}`);
    const template = await getTemplate(db, data.templateId);
    if (!template) throw new AppError("not-found.entries.add.template", `Template id: ${data.templateId}`);
    return insertEntry(db, data, template);
  });
}

function toInsertEntriesItemError(e: unknown): InsertEntriesItemError {
  if (e instanceof ZodError) {
    // WHY: zod issue messages carry AppError-catalog codes (see getEntryContentValidation),
    // so the first issue becomes the code and any remaining issues become details.
    const [first, ...rest] = e.issues;
    const details = rest.map((issue) => issue.message).join(", ");
    return details ? { code: first?.message ?? "unknown", details } : { code: first?.message ?? "unknown" };
  }
  if (isAppError(e)) {
    return e.details ? { code: e.code, details: e.details } : { code: e.code };
  }
  return { code: "unknown", details: e instanceof Error ? e.message : String(e) };
}

export async function addEntries(db: DB, data: InsertEntryData[]): Promise<InsertEntriesResponse> {
  if (data.length === 0) return [];

  const distinctDeckIds = [...new Set(data.map((entry) => entry.deckId))];
  const foundDeckIds = new Set((await getDecks(db, distinctDeckIds)).map((deck) => deck.id));
  const templates = await getTemplatesByIds(db, [...new Set(data.map((entry) => entry.templateId))]);

  const results: InsertEntriesResponse = [];
  for (const entry of data) {
    // INVARIANT: same order as desktop `add_entries`; a row missing both must report deck, not template.
    if (!foundDeckIds.has(entry.deckId)) {
      results.push({ error: { code: "not-found.entries.add.deck" } });
      continue;
    }
    const template = templates.get(entry.templateId);
    if (!template) {
      results.push({ error: { code: "not-found.entries.add.template" } });
      continue;
    }
    try {
      await insertEntry(db, entry, template);
      results.push({});
    } catch (e) {
      results.push({ error: toInsertEntriesItemError(e) });
    }
  }
  return results;
}

/** Saves the entry's content and creates the cards of layouts that now show something; it never deletes a card. */
export async function updateEntry(db: DB, { id, values }: UpdateEntryData) {
  return throwKnownError("db.update", async () => {
    const entry = await getEntry(db, id);
    if (!entry) throw new AppError("not-found.entries.update.entry", `Entry id: ${id}`);
    const template = await getTemplate(db, entry.templateId);
    if (!template) throw new AppError("not-found.entries.update.template", `Template id: ${entry.templateId}`);
    const content = getUpdateEntrySchema(template).parse(values).content as EntryContent;

    // INVARIANT: a save with nothing changed writes nothing, so the update time moves only with an edit
    // (ENTRIES.md §Editing Entries). Twin of Rust `update_entry`.
    const keys = Object.keys(content);
    const isUnchanged =
      keys.length === Object.keys(entry.content).length &&
      keys.every((key) => entry.content[key]?.text === content[key]?.text);
    if (isUnchanged) return entry;

    const now = nowMs();
    await db.transaction(async (tx) => {
      await tx.run(`UPDATE entries SET content = ?, updated_at = ? WHERE id = ?`, [JSON.stringify(content), now, id]);
      await createCards(tx, id, entry.deckId, getCardLayouts(template.content.layouts, content), now);
    });
    return parseRow(entryRowSchema, await db.get(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ? LIMIT 1`, [id]));
  });
}

/** Deletes the entries, with their cards and the cards' reviews; an id with no entry is skipped. */
export async function deleteEntries(db: DB, { ids }: DeleteEntriesData) {
  if (ids.length === 0) return;
  return throwKnownError("db.delete", async () => {
    const list = placeholders(ids.length);
    await db.transaction(async (tx) => {
      await tx.run(`DELETE FROM reviews WHERE card_id IN (SELECT id FROM cards WHERE entry_id IN (${list}))`, ids);
      await tx.run(`DELETE FROM cards WHERE entry_id IN (${list})`, ids);
      await tx.run(`DELETE FROM entries WHERE id IN (${list})`, ids);
    });
  });
}

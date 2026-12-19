import { AppError, isAppError, mintedUuidv7, throwKnownError } from "@koloda/app";
import {
  changeTags,
  entryRowSchema,
  getCardLayouts,
  getInsertEntrySchema,
  getUpdateEntrySchema,
  libraryTags,
  normalizeTags,
  respellTags,
} from "@koloda/srs";
import type {
  DeleteEntriesData,
  Entry,
  EntryContent,
  InsertEntriesItemError,
  InsertEntriesResponse,
  InsertEntryData,
  Template,
  UpdateEntriesTagsData,
  UpdateEntryData,
} from "@koloda/srs";
import { ZodError } from "zod";
import { ENTRY_SELECT } from "./columns";
import { createCards } from "./entry-cards";
import { getDeck, getDecks } from "./decks";
import type { DB } from "./db";
import { parseRow, parseRowOrUndefined } from "./parse-rows";
import { idSlices, nowMs, placeholders } from "./sql";
import { getTemplate, getTemplatesByIds } from "./templates";

// Entry SQL. Twin of Rust `repo/entries.rs`: an entry holds the content its cards study, and adding or editing one
// creates the card of every layout that shows something (ENTRIES.md).

export async function getEntry(db: DB, id: Entry["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ? LIMIT 1`, [id]);
    return parseRowOrUndefined(entryRowSchema, result);
  });
}

/** The library's tags (`libraryTags`). */
export async function getTags(db: DB) {
  return throwKnownError("db.get", async () => libraryTags(await selectTags(db)));
}

// INVARIANT: in entry order, so a tag's first spelling is its oldest entry's (`libraryTags`). Twin of Rust
// `select_tags` (crates/koloda/src/repo/entries.rs).
async function selectTags(db: Pick<DB, "all">) {
  const rows = await db.all(`SELECT t.value FROM entries e, json_each(e.tags) t ORDER BY e.id, t.key`);
  return rows.map((row) => String(row.value));
}

/** Each library tag's spelling, keyed by its lower case, for `respellTags`. */
async function getTagSpellings(db: Pick<DB, "all">) {
  const spellings = new Map<string, string>();
  respellTags(await selectTags(db), [], spellings);
  return spellings;
}

async function insertEntry(db: DB, data: InsertEntryData, template: Template, spellings: Map<string, string>) {
  const validated = getInsertEntrySchema(template).parse(data);
  const content = validated.content as EntryContent;
  const tags = respellTags(normalizeTags(validated.tags ?? []), [], spellings);
  const id = mintedUuidv7();
  const now = nowMs();
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO entries (id, deck_id, template_id, source_id, content, tags, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        validated.deckId,
        validated.templateId,
        validated.sourceId ?? null,
        JSON.stringify(content),
        JSON.stringify(tags),
        now,
      ],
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
    return insertEntry(db, data, template, await getTagSpellings(db));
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

  const spellings = await getTagSpellings(db);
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
      await insertEntry(db, entry, template, spellings);
      results.push({});
    } catch (e) {
      results.push({ error: toInsertEntriesItemError(e) });
    }
  }
  return results;
}

/**
 * Saves the entry's content and tags, and creates the cards of layouts that now show something; it never deletes a
 * card.
 */
export async function updateEntry(db: DB, { id, values }: UpdateEntryData) {
  return throwKnownError("db.update", async () => {
    const entry = await getEntry(db, id);
    if (!entry) throw new AppError("not-found.entries.update.entry", `Entry id: ${id}`);
    const template = await getTemplate(db, entry.templateId);
    if (!template) throw new AppError("not-found.entries.update.template", `Template id: ${entry.templateId}`);
    const parsed = getUpdateEntrySchema(template).parse(values);
    const content = parsed.content as EntryContent;
    const tags = parsed.tags
      ? respellTags(normalizeTags(parsed.tags), entry.tags, await getTagSpellings(db))
      : entry.tags;

    // INVARIANT: a save with nothing changed writes nothing, so the update time moves only with an edit
    // (ENTRIES.md §Editing Entries). A tag change is not an edit, so it leaves the update time alone. Twin of Rust
    // `update_entry`.
    const keys = Object.keys(content);
    const isContentUnchanged =
      keys.length === Object.keys(entry.content).length &&
      keys.every((key) => entry.content[key]?.text === content[key]?.text);
    const areTagsUnchanged = tags.length === entry.tags.length && tags.every((tag, index) => tag === entry.tags[index]);
    if (isContentUnchanged && areTagsUnchanged) return entry;

    const now = nowMs();
    await db.transaction(async (tx) => {
      if (!isContentUnchanged) {
        await tx.run(`UPDATE entries SET content = ?, updated_at = ? WHERE id = ?`, [JSON.stringify(content), now, id]);
        await createCards(tx, id, entry.deckId, getCardLayouts(template.content.layouts, content), now);
      }
      if (!areTagsUnchanged) await tx.run(`UPDATE entries SET tags = ? WHERE id = ?`, [JSON.stringify(tags), id]);
    });
    return parseRow(entryRowSchema, await db.get(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ? LIMIT 1`, [id]));
  });
}

/** Deletes the entries, with their cards and the cards' reviews; an id with no entry is skipped. */
export async function deleteEntries(db: DB, { ids }: DeleteEntriesData) {
  if (ids.length === 0) return;
  return throwKnownError("db.delete", async () => {
    await db.transaction(async (tx) => {
      for (const slice of idSlices(ids)) {
        const list = placeholders(slice.length);
        await tx.run(`DELETE FROM reviews WHERE card_id IN (SELECT id FROM cards WHERE entry_id IN (${list}))`, slice);
        await tx.run(`DELETE FROM cards WHERE entry_id IN (${list})`, slice);
        await tx.run(`DELETE FROM entries WHERE id IN (${list})`, slice);
      }
    });
  });
}

/** Adds and removes tags on the entries (`UpdateEntriesTagsData`); an entry whose tags do not change is not written. */
export async function updateEntriesTags(db: DB, { ids, add, remove }: UpdateEntriesTagsData) {
  if (ids.length === 0) return;
  return throwKnownError("db.update", async () => {
    await db.transaction(async (tx) => {
      const spellings = await getTagSpellings(tx);
      for (const id of ids) {
        const entry = parseRowOrUndefined(
          entryRowSchema,
          await tx.get(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ?`, [id]),
        );
        if (!entry) continue;
        const tags = respellTags(changeTags(entry.tags, add, remove), entry.tags, spellings);
        const isUnchanged = tags.length === entry.tags.length && tags.every((tag, index) => tag === entry.tags[index]);
        if (!isUnchanged) await tx.run(`UPDATE entries SET tags = ? WHERE id = ?`, [JSON.stringify(tags), id]);
      }
    });
  });
}

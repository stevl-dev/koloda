import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EntryContent, Template } from "@koloda/srs";
import { getCards } from "./cards";
import type { DB } from "./db";
import { addEntries, addEntry, deleteEntries, getEntry, updateEntry } from "./entries";
import { getReviews } from "./reviews";
import type { TestDb } from "../test/test-helpers";
import { createTestDb, getTestCard, insertReviewFor, MISSING_ID, seedDeck, seedTemplate } from "../test/test-helpers";

// Twins of `crates/koloda/tests/integration/entries_integration_tests.rs`.

const FRONT = "01900000-0000-7000-8000-000000000001";
const BACK = "01900000-0000-7000-8000-000000000002";
const FIRST_LAYOUT = "01900000-0000-7000-8000-0000000000a1";
const SECOND_LAYOUT = "01900000-0000-7000-8000-0000000000a2";

/** A required front and an optional back, shown front first. */
const SIMPLE: Template["content"] = {
  fields: [
    { id: FRONT, title: "Front", type: "text", isRequired: true },
    { id: BACK, title: "Back", type: "text", isRequired: false },
  ],
  layouts: [
    {
      id: FIRST_LAYOUT,
      title: "Card 1",
      items: [
        { field: FRONT, operation: "display" },
        { field: BACK, operation: "reveal" },
      ],
    },
  ],
};

/** `SIMPLE` with a second layout that shows the optional back and reveals the front: a reverse card. */
const REVERSE: Template["content"] = {
  ...SIMPLE,
  layouts: [
    ...SIMPLE.layouts,
    {
      id: SECOND_LAYOUT,
      title: "Card 2",
      items: [
        { field: BACK, operation: "display" },
        { field: FRONT, operation: "reveal" },
      ],
    },
  ],
};

function content(front: string, back: string): EntryContent {
  return { [FRONT]: { text: front }, [BACK]: { text: back } };
}

async function setup(db: DB, templateContent: Template["content"]) {
  const template = await seedTemplate(db, { content: templateContent });
  const deck = await seedDeck(db, { templateId: template.id });
  return { deckId: deck.id, templateId: template.id };
}

async function entryCards(db: DB, deckId: string, entryId: string) {
  return (await getCards(db, { deckId })).filter((card) => card.entryId === entryId);
}

async function layoutsOf(db: DB, deckId: string, entryId: string) {
  return (await entryCards(db, deckId, entryId)).map((card) => card.layoutId);
}

describe("entries repository integration", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    await testDb.close();
  });

  it("round-trips every insert field", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, SIMPLE);

    const added = await addEntry(db, {
      deckId,
      templateId,
      content: content("question", "answer"),
      sourceId: "anki:1234567890",
      tags: ["japanese::grammar"],
    });

    expect(await getEntry(db, added.id)).toEqual({
      id: added.id,
      deckId,
      templateId,
      sourceId: "anki:1234567890",
      content: content("question", "answer"),
      tags: ["japanese::grammar"],
      createdAt: expect.any(Date),
      updatedAt: null,
    });
  });

  it.each([
    ["both sides filled", "answer", [FIRST_LAYOUT, SECOND_LAYOUT]],
    ["the back empty", "", [FIRST_LAYOUT]],
    ["the back whitespace", "  \n", [FIRST_LAYOUT]],
  ])("makes a card per layout that shows something: %s", async (_name, back, layouts) => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, REVERSE);

    const entry = await addEntry(db, { deckId, templateId, content: content("question", back) });

    expect(await layoutsOf(db, deckId, entry.id)).toEqual(layouts);
    for (const card of await entryCards(db, deckId, entry.id)) {
      expect(card).toMatchObject({ deckId, templateId, content: entry.content, state: 0 });
    }
  });

  it("rejects an entry that makes no card", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, SIMPLE);

    await expect(addEntry(db, { deckId, templateId, content: content("  ", "answer") })).rejects.toMatchObject({
      issues: [{ message: "validation.entries.content.no-cards" }],
    });
    expect(await getCards(db, { deckId })).toEqual([]);
  });

  it("creates the second layout's card when an edit fills its field", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, REVERSE);
    const entry = await addEntry(db, { deckId, templateId, content: content("question", "") });
    const [first] = await entryCards(db, deckId, entry.id);

    const edited = await updateEntry(db, { id: entry.id, values: { content: content("question", "answer") } });

    expect(edited.updatedAt).not.toBeNull();
    expect(await layoutsOf(db, deckId, entry.id)).toEqual([FIRST_LAYOUT, SECOND_LAYOUT]);
    const cards = await entryCards(db, deckId, entry.id);
    expect(cards[0]?.id).toBe(first?.id);
    for (const card of cards) {
      expect(card.content).toEqual(content("question", "answer"));
      expect(card.updatedAt).toEqual(edited.updatedAt);
    }
  });

  it("never deletes a card on an edit", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, REVERSE);
    const entry = await addEntry(db, { deckId, templateId, content: content("question", "answer") });

    await updateEntry(db, { id: entry.id, values: { content: content("question", "") } });

    expect(await layoutsOf(db, deckId, entry.id)).toEqual([FIRST_LAYOUT, SECOND_LAYOUT]);
  });

  it("rejects an edit that would make no card and keeps the content", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, SIMPLE);
    const entry = await addEntry(db, { deckId, templateId, content: content("question", "answer") });

    await expect(updateEntry(db, { id: entry.id, values: { content: content(" ", "answer") } })).rejects.toMatchObject({
      issues: [{ message: "validation.entries.content.no-cards" }],
    });
    expect((await getEntry(db, entry.id))?.content).toEqual(content("question", "answer"));
  });

  // Twin of `an_edit_with_unchanged_content_keeps_the_update_time`.
  it("keeps the update time when a save changes nothing", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, SIMPLE);
    const entry = await addEntry(db, { deckId, templateId, content: content("question", "answer") });

    const updated = await updateEntry(db, { id: entry.id, values: { content: entry.content } });

    expect(updated).toEqual(entry);
  });

  it("rejects an edit of a missing entry, or of one whose template is gone", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, SIMPLE);
    const entry = await addEntry(db, { deckId, templateId, content: content("question", "answer") });
    // WHY: the template foreign key blocks this delete; only a corrupt or synced row reaches it.
    await db.exec("PRAGMA foreign_keys = OFF");
    await db.run("DELETE FROM templates WHERE id = ?", [templateId]);
    await db.exec("PRAGMA foreign_keys = ON");
    const values = { content: content("question", "answer") };

    await expect(updateEntry(db, { id: MISSING_ID, values })).rejects.toMatchObject({
      code: "not-found.entries.update.entry",
    });
    await expect(updateEntry(db, { id: entry.id, values })).rejects.toMatchObject({
      code: "not-found.entries.update.template",
    });
  });

  it("rejects an add to a missing deck or template", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, SIMPLE);

    await expect(addEntry(db, { deckId: MISSING_ID, templateId, content: content("q", "a") })).rejects.toMatchObject({
      code: "not-found.entries.add.deck",
    });
    await expect(addEntry(db, { deckId, templateId: MISSING_ID, content: content("q", "a") })).rejects.toMatchObject({
      code: "not-found.entries.add.template",
    });
  });

  it("reports each batch item and keeps the ones that succeed", async () => {
    const { db } = testDb;
    const a = await setup(db, SIMPLE);
    const b = await setup(db, REVERSE);

    const results = await addEntries(db, [
      { ...a, content: content("first", "answer") },
      { ...a, deckId: MISSING_ID, content: content("second", "answer") },
      { ...a, templateId: MISSING_ID, content: content("third", "answer") },
      { ...a, content: content("", "answer") },
      { ...b, content: content("fifth", "answer") },
    ]);

    expect(results.map((result) => result.error?.code)).toEqual([
      undefined,
      "not-found.entries.add.deck",
      "not-found.entries.add.template",
      "validation.entries.content.field-empty",
      undefined,
    ]);
    expect(await getCards(db, { deckId: a.deckId })).toHaveLength(1);
    expect(await getCards(db, { deckId: b.deckId })).toHaveLength(2);
    expect(await addEntries(db, [])).toEqual([]);
  });

  it.each([
    [
      "add",
      async (db: DB, ids: { deckId: string; templateId: string }, value: EntryContent) => {
        return (await addEntry(db, { ...ids, content: value })).id;
      },
    ],
    [
      "batch add",
      async (db: DB, ids: { deckId: string; templateId: string }, value: EntryContent) => {
        expect(await addEntries(db, [{ ...ids, content: value }])).toEqual([{}]);
        return (await getCards(db, { deckId: ids.deckId }))[0]!.entryId;
      },
    ],
    [
      "update",
      async (db: DB, ids: { deckId: string; templateId: string }, value: EntryContent) => {
        const { id } = await addEntry(db, { ...ids, content: content("other", "answer") });
        await updateEntry(db, { id, values: { content: value } });
        return id;
      },
    ],
  ])("stores only the template's fields on %s", async (_name, write) => {
    const { db } = testDb;
    const ids = await setup(db, SIMPLE);

    const id = await write(db, ids, { ...content("question", "answer"), [MISSING_ID]: { text: "stray" } });

    expect((await getEntry(db, id))?.content).toEqual(content("question", "answer"));
  });

  it("deletes the entries with their cards and reviews only", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, REVERSE);
    const add = async (front: string) => (await addEntry(db, { deckId, templateId, content: content(front, "a") })).id;
    const [first, second, third] = [await add("first"), await add("second"), await add("third")];
    for (const card of await getCards(db, { deckId })) await insertReviewFor(db, card.id);
    const firstCards = await entryCards(db, deckId, first);

    await deleteEntries(db, { ids: [first, third, MISSING_ID] });

    for (const id of [first, third]) {
      expect(await getEntry(db, id)).toBeUndefined();
      expect(await entryCards(db, deckId, id)).toEqual([]);
    }
    for (const card of firstCards) expect(await getReviews(db, { cardId: card.id })).toEqual([]);
    const remaining = await getCards(db, { deckId });
    expect(remaining).toHaveLength(2);
    expect(remaining.every((card) => card.entryId === second)).toBe(true);

    await deleteEntries(db, { ids: [] });
    expect(await getCards(db, { deckId })).toHaveLength(2);
  });

  // WHY: web only; native deletes in cohorts of its own. SQLite binds at most 32,766 values in one statement.
  it("deletes a selection larger than one statement can bind", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, REVERSE);
    const id = (await addEntry(db, { deckId, templateId, content: content("first", "a") })).id;
    const missing = Array.from({ length: 33_000 }, (_, i) => `missing-${i}`);

    await deleteEntries(db, { ids: [...missing, id] });

    expect(await getEntry(db, id)).toBeUndefined();
    expect(await getCards(db, { deckId })).toEqual([]);
  });

  it("lists each entry's cards together, oldest entry first", async () => {
    const { db } = testDb;
    const { deckId, templateId } = await setup(db, REVERSE);
    const first = (await addEntry(db, { deckId, templateId, content: content("first", "") })).id;
    const second = (await addEntry(db, { deckId, templateId, content: content("second", "back") })).id;
    await updateEntry(db, { id: first, values: { content: content("first", "back") } });

    const order = (await getCards(db, { deckId })).map((card) => [card.entryId, card.layoutId]);

    expect(order).toEqual([
      [first, FIRST_LAYOUT],
      [first, SECOND_LAYOUT],
      [second, FIRST_LAYOUT],
      [second, SECOND_LAYOUT],
    ]);
    expect((await getTestCard(db, (await getCards(db, { deckId }))[0]!.id)).entryId).toBe(first);
  });
});

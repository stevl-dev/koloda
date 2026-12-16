import { generateUuidv7 } from "@koloda/app";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestDb } from "../test/test-helpers";
import {
  addCard,
  createCardContent,
  createTestDb,
  insertReviewFor,
  isForeignKeyError,
  MISSING_ID,
  seedDeck,
  seedDeckContext,
  seedTemplate,
} from "../test/test-helpers";
import { getCards } from "./cards";
import { deleteDeck } from "./decks";
import { deleteEntries } from "./entries";
import { getReviews } from "./reviews";

describe("referential integrity integration", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    await testDb.close();
  });

  it("rejects inserting an entry whose deck_id references a missing deck with a foreign-key violation", async () => {
    const { db } = testDb;
    const template = await seedTemplate(db);

    await expect(
      db.run("INSERT INTO entries (id, deck_id, template_id, content, created_at) VALUES (?, ?, ?, ?, ?)", [
        generateUuidv7(),
        MISSING_ID,
        template.id,
        "{}",
        Date.now(),
      ]),
    ).rejects.toSatisfy(isForeignKeyError);
  });

  it("rejects inserting a card whose entry_id references a missing entry with a foreign-key violation", async () => {
    const { db } = testDb;
    const deck = await seedDeck(db);

    await expect(
      db.run("INSERT INTO cards (id, entry_id, deck_id, layout_id, created_at) VALUES (?, ?, ?, ?, ?)", [
        generateUuidv7(),
        MISSING_ID,
        deck.id,
        MISSING_ID,
        Date.now(),
      ]),
    ).rejects.toSatisfy(isForeignKeyError);
  });

  it("deleting a deck deletes its cards after leaf-first review and card deletes", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const otherDeck = await seedDeck(db, {
      title: "Other deck",
      algorithmId: deck.algorithmId,
      templateId: template.id,
    });
    const otherCard = await addCard(db, {
      deckId: otherDeck.id,
      templateId: template.id,
      content: createCardContent(template),
    });

    const card = await addCard(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });
    await addCard(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });

    await insertReviewFor(db, card.id);
    expect(await getReviews(db, { cardId: card.id })).toHaveLength(1);

    expect(await getCards(db, { deckId: deck.id })).toHaveLength(2);

    await deleteDeck(db, { id: deck.id });

    expect(await getCards(db, { deckId: deck.id })).toEqual([]);
    expect(await getReviews(db, { cardId: card.id })).toEqual([]);
    // Twin of the other-deck check in `delete_deck_removes_deck_and_cascades_cards_and_reviews`.
    expect((await getCards(db, { deckId: otherDeck.id })).map((row) => row.id)).toEqual([otherCard.id]);
  });

  it("deleting an entry deletes its cards' reviews after a leaf-first review delete", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const card = await addCard(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });

    await insertReviewFor(db, card.id);
    expect(await getReviews(db, { cardId: card.id })).toHaveLength(1);

    await deleteEntries(db, { ids: [card.entryId] });

    expect(await getReviews(db, { cardId: card.id })).toEqual([]);
  });

  it("rejects deleting a template still referenced by a deck with a foreign-key violation", async () => {
    const { db } = testDb;
    const { template } = await seedDeckContext(db);

    await expect(db.run("DELETE FROM templates WHERE id = ?", [template.id])).rejects.toSatisfy(isForeignKeyError);

    const [{ count }] = await db.all("SELECT COUNT(*) AS count FROM templates WHERE id = ?", [template.id]);
    expect(Number(count)).toBe(1);
  });

  it("rejects deleting a template still referenced only by an entry with a foreign-key violation", async () => {
    const { db } = testDb;
    const deck = await seedDeck(db);
    const template = await seedTemplate(db);

    await addCard(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });

    await expect(db.run("DELETE FROM templates WHERE id = ?", [template.id])).rejects.toSatisfy(isForeignKeyError);

    const [{ count }] = await db.all("SELECT COUNT(*) AS count FROM templates WHERE id = ?", [template.id]);
    expect(Number(count)).toBe(1);
  });
});

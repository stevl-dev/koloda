import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAlgorithm, getAlgorithms } from "./algorithms";
import { getCards, resetCardsProgress, setCardsDueDate, setCardsSuspended } from "./cards";
import { getConversation, getConversations } from "./conversations";
import type { DB } from "./db";
import { addDeck, deleteDeck, getDeck, getDeckSubtreeTotals, getDecks, updateDeck } from "./decks";
import { addEntry, deleteEntries, getTags, updateEntriesTags, updateEntry } from "./entries";
import { getLessonCards, getLessons, submitLessonResult } from "./lessons";
import { getCardReviewTotals, getReviews } from "./reviews";
import { getSettings, setSettingsValues } from "./settings";
import { getStatistics } from "./statistics";
import { getTemplate, getTemplates } from "./templates";
import { holds, observe, readRepoTables, seed, timestampsAsDates } from "../test/repo-cases";
import type { TestDb } from "../test/test-helpers";
import { createTestDb } from "../test/test-helpers";

// The shared repository cases (`crates/koloda/tests/repo-cases/`); `cargo test` runs the same files over `koloda`.
const OPERATIONS: Record<string, (db: DB, input: Record<string, never>) => Promise<unknown>> = {
  getAlgorithms: (db) => getAlgorithms(db),
  getAlgorithm: (db, input) => getAlgorithm(db, input.id),
  getDecks: (db, input) => getDecks(db, input.ids),
  getDeck: (db, input) => getDeck(db, input.id),
  addDeck: (db, input) => addDeck(db, input.data),
  // WHY: a move can change another deck's parent, so the adapter also returns every deck after it.
  updateDeck: async (db, input) => ({ deck: await updateDeck(db, input.data), decks: await getDecks(db) }),
  deleteDeck: async (db, input) => {
    await deleteDeck(db, input.data);
    return leftAfterDelete(db);
  },
  getDeckSubtreeTotals: (db, input) => getDeckSubtreeTotals(db, input.id),
  getConversations: (db) => getConversations(db),
  getConversation: (db, input) => getConversation(db, input.id),
  getLessons: (db, input) => getLessons(db, input.dueAt, input.filters),
  getLessonCards: (db, input) => getLessonCards(db, input.dueAt, input.filters, input.amounts),
  submitLessonResult: async (db, input) => {
    await submitLessonResult(db, input.data);
    return rowsAfterWrite(db);
  },
  getCards: (db, input) => getCards(db, { deckId: input.deckId, withSubdecks: input.withSubdecks }),
  getCardReviewTotals: (db, input) =>
    getCardReviewTotals(db, { deckId: input.deckId, withSubdecks: input.withSubdecks }),
  getStatistics: (db, input) => getStatistics(db, input),
  getTemplates: (db) => getTemplates(db),
  getTemplate: (db, input) => getTemplate(db, input.id),
  addEntry: (db, input) => addEntry(db, input.data),
  updateEntry: (db, input) => updateEntry(db, input.data),
  updateEntriesTags: async (db, input) => {
    await updateEntriesTags(db, input.data);
    return tagsAfterUpdate(db);
  },
  getTags: (db) => getTags(db),
  deleteEntries: async (db, input) => {
    await deleteEntries(db, input.data);
    return rowsAfterWrite(db);
  },
  resetCardsProgress: async (db, input) => {
    await resetCardsProgress(db, input.data);
    return rowsAfterWrite(db);
  },
  setCardsDueDate: async (db, input) => {
    await setCardsDueDate(db, input.data);
    return cardsAndReviews(db, input.deckId);
  },
  setCardsSuspended: async (db, input) => {
    await setCardsSuspended(db, input.data);
    return cardsAndReviews(db, input.deckId);
  },
  setSettingsValues: async (db, input) => settingsAfterWrite(db, await setSettingsValues(db, { values: input.values })),
};

/** The deck's cards in list order, and their reviews in the same order. */
async function cardsAndReviews(db: DB, deckId: string) {
  const cards = await getCards(db, { deckId });
  const reviews = await Promise.all(cards.map((card) => getReviews(db, { cardId: card.id })));
  return { cards, reviews: reviews.flat() };
}

/** The values a settings write replaced, the rows it saved, and both rows after it. */
async function settingsAfterWrite(db: DB, replaced: unknown[]) {
  const learning = await getSettings(db, "learning");
  const interfaceRow = await getSettings(db, "interface");
  return {
    replaced,
    // WHY: a seed step inserts its row, which leaves `updatedAt` unset, so a stamp means the write saved the row.
    saved: [learning, interfaceRow].flatMap((row) => (row?.updatedAt ? [row.name] : [])),
    learning: learning?.content,
    interface: interfaceRow?.content,
  };
}

/** What a card write left, since it returns nothing: entries, cards with their progress, and each review's card,
 * all in id order. */
async function rowsAfterWrite(db: DB) {
  const entries = await db.all(`SELECT id FROM entries ORDER BY id`);
  const cards = await db.all(`SELECT id, state, due_at, reps, lapses FROM cards ORDER BY id`);
  const reviews = await db.all(`SELECT card_id FROM reviews ORDER BY id`);
  const optionalNumber = (value: unknown) => (value == null ? null : Number(value));
  return {
    entries: entries.map((row) => row["id"]),
    cards: cards.map((row) => ({
      id: row["id"],
      state: Number(row["state"]),
      dueAt: optionalNumber(row["due_at"]),
      reps: Number(row["reps"]),
      lapses: Number(row["lapses"]),
    })),
    reviews: reviews.map((row) => row["card_id"]),
  };
}

/** What a tag update left, since it returns nothing: each entry's tags, in id order. */
async function tagsAfterUpdate(db: DB) {
  const rows = await db.all(`SELECT tags FROM entries ORDER BY id`);
  return rows.map((row) => JSON.parse(String(row["tags"])) as string[]);
}

/** What a delete left, since it returns nothing: the decks' ids in list order, and how many cards and reviews. */
async function leftAfterDelete(db: DB) {
  const count = async (table: string) => Number((await db.get(`SELECT COUNT(*) AS n FROM ${table}`))?.["n"]);
  return {
    decks: (await getDecks(db)).map((deck) => deck.id),
    cards: await count("cards"),
    reviews: await count("reviews"),
  };
}

describe("shared repository cases", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    await testDb.close();
  });

  describe.each(readRepoTables())("$file $operation", ({ operation, cases }) => {
    it.each(cases)("$name", async (repoCase) => {
      const call = OPERATIONS[operation];
      if (!call) throw new Error(`no web adapter for operation \`${operation}\``);
      const { db } = testDb;

      const names = await seed(db, repoCase);
      const input = timestampsAsDates(names.resolve(repoCase.input)) as Record<string, never>;
      const observed = await observe(names, () => call(db, input));

      // WHY: `holds` reads `expect` as a subset of the result; carrying both shows them when it fails.
      expect({ holds: holds(repoCase.expect, observed), expected: repoCase.expect, observed }).toMatchObject({
        holds: true,
      });
    });
  });
});

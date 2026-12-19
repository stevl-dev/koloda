import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Card } from "@koloda/srs";
import { getCardCounts, getCards, resetCardProgress, resetCardsProgress } from "./cards";
import { getReviews } from "./reviews";
import type { TestDb } from "../test/test-helpers";
import {
  addCard,
  createCardContent,
  createTestDb,
  insertReviewFor,
  MISSING_ID,
  seedDeckContext,
} from "../test/test-helpers";

const SCHEDULED_CARD = {
  state: 2,
  dueAt: new Date("2030-03-17T17:46:40.000Z"),
  stability: 3.25,
  stabilityFast: 2.75,
  difficulty: 6.5,
  scheduledDays: 0.5,
  learningSteps: 4,
  reps: 11,
  lapses: 5,
  lastReviewedAt: new Date("2027-01-15T08:00:00.000Z"),
} satisfies Partial<Card>;

describe("cards repository integration", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    await testDb.close();
  });

  it("counts cards grouped by deck", async () => {
    const { db } = testDb;
    const first = await seedDeckContext(db);
    const second = await seedDeckContext(db);
    await addCard(db, {
      deckId: first.deck.id,
      templateId: first.template.id,
      content: createCardContent(first.template),
    });
    await addCard(db, {
      deckId: first.deck.id,
      templateId: first.template.id,
      content: createCardContent(first.template),
    });
    await addCard(db, {
      deckId: second.deck.id,
      templateId: second.template.id,
      content: createCardContent(second.template),
    });

    const counts = await getCardCounts(db);

    expect(counts[first.deck.id]).toEqual({ cards: 2, entries: 2 });
    expect(counts[second.deck.id]).toEqual({ cards: 1, entries: 1 });
    // Decks without cards simply have no entry.
    expect(counts[MISSING_ID]).toBeUndefined();
  });

  // Twin of `get_card_reads_its_entry_deck_template_and_content`
  // in `crates/koloda/tests/integration/cards_integration_tests.rs`.
  it("reads its entry's deck, template, and content beside its own scheduling", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const content = createCardContent(template);

    // WHY: no two columns share a value, so a swap in the select or the row mapper fails the comparison.
    const added = await addCard(db, { ...SCHEDULED_CARD, deckId: deck.id, templateId: template.id, content });
    const [stored] = await getCards(db, { deckId: deck.id });

    expect(stored).toEqual({
      ...SCHEDULED_CARD,
      id: added.id,
      entryId: added.entryId,
      layoutId: template.content.layouts[0]!.id,
      deckId: deck.id,
      templateId: template.id,
      content,
      tags: [],
      createdAt: expect.any(Date),
      updatedAt: null,
    });
    expect(added.entryId).not.toBe(added.id);
  });

  it("reads a legacy NULL stability and difficulty as 0", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const card = await addCard(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });
    await db.run("UPDATE cards SET stability = NULL, difficulty = NULL WHERE id = ?", [card.id]);

    const [stored] = await getCards(db, { deckId: deck.id });

    expect(stored).toMatchObject({ stability: 0, difficulty: 0 });
  });

  it("clears reviews and resets scheduling fields when card progress is reset", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const card = await addCard(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
      state: 2,
      dueAt: new Date("2026-01-15T09:00:00.000Z"),
      stability: 7.5,
      difficulty: 3.25,
      scheduledDays: 12,
      learningSteps: 2,
      reps: 9,
      lapses: 1,
      lastReviewedAt: new Date("2026-01-10T09:00:00.000Z"),
    });

    await insertReviewFor(db, card.id);

    const resetCard = await resetCardProgress(db, { id: card.id });
    const reviews = await getReviews(db, { cardId: card.id });

    expect(resetCard).toMatchObject({
      id: card.id,
      state: 0,
      dueAt: null,
      stability: 0,
      difficulty: 0,
      scheduledDays: 0,
      learningSteps: 0,
      reps: 0,
      lapses: 0,
      lastReviewedAt: null,
    });
    expect(resetCard.updatedAt).toEqual(card.updatedAt);
    expect(reviews).toEqual([]);
  });

  // Twin of `reset_cards_progress_resets_graded_cards_and_skips_new_and_missing_ones`
  // in `crates/koloda/tests/integration/cards_integration_tests.rs`.
  it("bulk reset resets the graded cards and skips New and missing ones", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const add = (state: number) =>
      addCard(db, {
        ...SCHEDULED_CARD,
        state,
        deckId: deck.id,
        templateId: template.id,
        content: createCardContent(template),
      });
    const learning = await add(1);
    const review = await add(2);
    const untouched = await add(0);
    const unselected = await add(2);
    // WHY: a New card never has reviews; this one does so the test can see that the reset left it alone.
    for (const card of [learning, review, untouched, unselected]) await insertReviewFor(db, card.id);

    await resetCardsProgress(db, { ids: [learning.id, review.id, untouched.id, MISSING_ID] });

    const byId = new Map((await getCards(db, { deckId: deck.id })).map((card) => [card.id, card]));
    for (const card of [learning, review]) {
      expect(byId.get(card.id)).toMatchObject({ state: 0, dueAt: null, reps: 0, lapses: 0, updatedAt: card.updatedAt });
      expect(await getReviews(db, { cardId: card.id })).toEqual([]);
    }
    expect(byId.get(untouched.id)).toEqual(untouched);
    expect(await getReviews(db, { cardId: untouched.id })).toHaveLength(1);
    expect(byId.get(unselected.id)).toEqual(unselected);
    expect(await getReviews(db, { cardId: unselected.id })).toHaveLength(1);
  });

  // WHY: web only; native resets in cohorts of its own. SQLite binds at most 32,766 values in one statement.
  it("bulk reset takes a selection larger than one statement can bind", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const card = await addCard(db, {
      ...SCHEDULED_CARD,
      state: 2,
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });
    const missing = Array.from({ length: 33_000 }, (_, i) => `missing-${i}`);

    await resetCardsProgress(db, { ids: [...missing, card.id] });

    expect((await getCards(db, { deckId: deck.id }))[0]).toMatchObject({ id: card.id, state: 0 });
  });
});

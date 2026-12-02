import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TestDb } from "../test/test-helpers";
import {
  createCardContent,
  createTestDb,
  insertReview,
  seedDeckContext,
  seedLearningSettings,
} from "../test/test-helpers";
import { addCard } from "./cards";
import { getTodaysReviewTotals } from "./reviews";
import { getStatistics } from "./statistics";

describe("statistics integration", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await testDb.close();
  });

  it("matches today's review totals on today's learning day", async () => {
    const { db } = testDb;
    const { algorithm, template, deck } = await seedDeckContext(db);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 0, 10, 12, 0, 0));
    await seedLearningSettings(db, { algorithm: algorithm.id, template: template.id }, { dayStartsAt: "04:00" });
    const card = await addCard(db, { deckId: deck.id, templateId: template.id, content: createCardContent(template) });

    // Seed: one review of each state today, an ignored one, and one two days ago.
    const now = new Date();
    const review = (state: number, isIgnored: boolean, createdAt: Date) =>
      insertReview(db, {
        cardId: card.id,
        rating: 3,
        state,
        dueAt: now,
        lastReviewedAt: null,
        reviewedAt: createdAt,
        stability: 1,
        stabilityFast: 1,
        difficulty: 5,
        scheduledDays: 0,
        learningSteps: 0,
        time: 10,
        isIgnored,
        createdAt,
      });
    await review(0, false, now);
    await review(1, false, now);
    await review(3, false, now);
    await review(2, false, now);
    await review(2, true, now);
    await review(2, false, new Date(2026, 0, 8, 12, 0, 0));

    const totals = await getTodaysReviewTotals(db);
    const { today: todayDate, days } = await getStatistics(db, {});
    const today = days.at(-1)!;

    expect(days).toHaveLength(2);
    expect(today.date).toBe("2026-01-10");
    expect(todayDate).toBe("2026-01-10");
    expect(today.new).toBe(totals.reviewTotals.untouched);
    expect(today.learning + today.relearning).toBe(totals.reviewTotals.learn);
    expect(today.review).toBe(totals.reviewTotals.review);
  });
});

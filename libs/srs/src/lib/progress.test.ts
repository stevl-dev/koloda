import { describe, expect, it } from "vitest";
import { cardRowSchema, cardValidation, updateCardProgressSchema } from "./cards";
import { insertReviewSchema, reviewRowSchema } from "./reviews";
import { observeRuleOutcome, readRuleCases } from "../test/rule-cases";

const DEFAULT_DATE = new Date("2024-01-01T00:00:00.000Z");

function validCardProgress(overrides: Record<string, unknown> = {}) {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    entryId: "01900000-0000-7000-8000-000000000001",
    layoutId: "01900000-0000-7000-8000-0000000000a1",
    clozeNumber: 0,
    deckId: "01900000-0000-7000-8000-000000000001",
    templateId: "01900000-0000-7000-8000-000000000001",
    content: { "1": { text: "Question" } },
    tags: [],
    state: 0,
    dueAt: null,
    stability: 5.0,
    stabilityFast: 4.0,
    difficulty: 5.0,
    scheduledDays: 1,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    ...overrides,
  };
}

function validUpdateCardProgress(overrides: Record<string, unknown> = {}) {
  const {
    id,
    state,
    stability,
    stabilityFast,
    difficulty,
    scheduledDays,
    learningSteps,
    reps,
    lapses,
    lastReviewedAt,
  } = validCardProgress(overrides);
  return {
    id,
    dueAt: DEFAULT_DATE,
    state,
    stability,
    stabilityFast,
    difficulty,
    scheduledDays,
    learningSteps,
    reps,
    lapses,
    lastReviewedAt,
  };
}

function validReview(overrides: Record<string, unknown> = {}) {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    cardId: "01900000-0000-7000-8000-000000000001",
    rating: 1,
    state: 0,
    dueAt: DEFAULT_DATE,
    lastReviewedAt: null,
    reviewedAt: DEFAULT_DATE,
    stability: 5.0,
    stabilityFast: 4.0,
    difficulty: 5.0,
    scheduledDays: 1,
    learningSteps: 0,
    time: 0,
    isIgnored: false,
    createdAt: DEFAULT_DATE,
    ...overrides,
  };
}

function validInsertReview(overrides: Record<string, unknown> = {}) {
  const { id: _id, createdAt: _createdAt, ...rest } = validReview(overrides);
  return rest;
}

describe.each([
  {
    name: "cardValidation",
    parse: (input: Record<string, unknown>) => cardValidation.safeParse(validCardProgress(input)),
  },
  {
    name: "updateCardProgressSchema",
    parse: (input: Record<string, unknown>) => updateCardProgressSchema.safeParse(validUpdateCardProgress(input)),
  },
])("$name progress", ({ parse }) => {
  it.each(readRuleCases("cards.json", "progress"))("$name", (ruleCase) => {
    expect(observeRuleOutcome(ruleCase, parse(ruleCase.input as Record<string, unknown>), () => undefined)).toEqual(
      ruleCase.expect,
    );
  });
});

describe("card progress validation", () => {
  it("defaults omitted stability and difficulty to 0", () => {
    const { stability: _rowS, difficulty: _rowD, ...rowWithout } = validCardProgress();
    const row = cardRowSchema.parse({ ...rowWithout, createdAt: DEFAULT_DATE, updatedAt: null });
    expect(row.stability).toBe(0);
    expect(row.difficulty).toBe(0);
  });

  it("rejects null stability and difficulty", () => {
    expect(cardValidation.safeParse(validCardProgress({ stability: null })).success).toBe(false);
    expect(cardValidation.safeParse(validCardProgress({ difficulty: null })).success).toBe(false);
    expect(
      cardRowSchema.safeParse({
        ...validCardProgress({ stability: null }),
        createdAt: DEFAULT_DATE,
        updatedAt: null,
      }).success,
    ).toBe(false);
    expect(
      cardRowSchema.safeParse({
        ...validCardProgress({ difficulty: null }),
        createdAt: DEFAULT_DATE,
        updatedAt: null,
      }).success,
    ).toBe(false);
  });
});

describe.each([
  {
    name: "insertReviewSchema",
    parse: (input: Record<string, unknown>) => insertReviewSchema.safeParse(validInsertReview(input)),
  },
  { name: "reviewRowSchema", parse: (input: Record<string, unknown>) => reviewRowSchema.safeParse(validReview(input)) },
])("$name", ({ parse }) => {
  it.each(readRuleCases("reviews.json", "insert"))("$name", (ruleCase) => {
    expect(observeRuleOutcome(ruleCase, parse(ruleCase.input as Record<string, unknown>), () => undefined)).toEqual(
      ruleCase.expect,
    );
  });
});

describe("review validation", () => {
  it.each(readRuleCases("reviews.json", "submit"))("insertReviewSchema: $name", (ruleCase) => {
    const result = insertReviewSchema.safeParse(validInsertReview(ruleCase.input as Record<string, unknown>));
    expect(observeRuleOutcome(ruleCase, result, () => undefined)).toEqual(ruleCase.expect);
  });

  it.each(readRuleCases("reviews.json", "row"))("reviewRowSchema: $name", (ruleCase) => {
    const result = reviewRowSchema.safeParse(validReview(ruleCase.input as Record<string, unknown>));
    expect(observeRuleOutcome(ruleCase, result, () => undefined)).toEqual(ruleCase.expect);
  });

  it("rejects null dueAt", () => {
    expect(reviewRowSchema.safeParse(validReview({ dueAt: null })).success).toBe(false);
    expect(insertReviewSchema.safeParse(validInsertReview({ dueAt: null })).success).toBe(false);
  });

  // Twin of koloda `InsertReviewData` / `Review`: serde rejects a missing key.
  it.each(["dueAt", "stability", "difficulty", "scheduledDays", "learningSteps", "time", "isIgnored"] as const)(
    "rejects omitted %s",
    (field) => {
      const { [field]: _rowOmitted, ...rowWithout } = validReview();
      expect(reviewRowSchema.safeParse(rowWithout).success).toBe(false);

      const { [field]: _insertOmitted, ...insertWithout } = validInsertReview();
      expect(insertReviewSchema.safeParse(insertWithout).success).toBe(false);
    },
  );
});

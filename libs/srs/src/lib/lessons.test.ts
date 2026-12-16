import type { AppError, TypedAnswerSettings } from "@koloda/app";
import { describe, expect, it } from "vitest";
import { diffTypedAnswer, getLessonLayoutItems, parseLessonResult, validateLessonAmounts } from "./lessons";
import type { LessonTemplate } from "./lessons";

// Twin of `crates/koloda/tests/domain/lessons_amounts_tests.rs`.
describe("validateLessonAmounts", () => {
  it("accepts zero amounts", () => {
    expect(() => validateLessonAmounts({ untouched: 0, learn: 0, review: 0, total: 0 })).not.toThrow();
  });

  it.each([
    { name: "untouched", amounts: { untouched: -1, learn: 0, review: 0, total: 0 } },
    { name: "learn", amounts: { untouched: 0, learn: -1, review: 0, total: 0 } },
    { name: "review", amounts: { untouched: 0, learn: 0, review: -1, total: 0 } },
  ])("rejects a negative $name amount", ({ amounts }) => {
    expect(() => validateLessonAmounts(amounts)).toThrow(
      expect.objectContaining({ code: "validation.lessons.amounts.negative" } satisfies Partial<AppError>),
    );
  });
});

const TYPED_ANSWER_DEFAULTS: TypedAnswerSettings = {
  diff: "character",
  matchCase: false,
  matchAccents: true,
  matchPunctuation: true,
  matchInnerWhitespace: true,
};

describe("diffTypedAnswer", () => {
  it.each([
    { typed: "casa", correct: "casa", isMatch: true },
    { typed: "  Casa\n", correct: "casa", isMatch: true },
    { typed: "casa", correct: " CASA ", isMatch: true },
    { typed: "la casa", correct: "lacasa", isMatch: false },
    { typed: "", correct: "casa", isMatch: false },
    { typed: "casas", correct: "casa", isMatch: false },
    { typed: "", correct: "", isMatch: true },
  ])("with the defaults, $typed against $correct matches: $isMatch", ({ typed, correct, isMatch }) => {
    expect(diffTypedAnswer(typed, correct, TYPED_ANSWER_DEFAULTS).isMatch).toBe(isMatch);
  });

  it.each([
    {
      name: "case counts",
      options: { matchCase: true },
      typed: "Casa",
      correct: "casa",
      isMatch: false,
    },
    {
      name: "accents ignored",
      options: { matchAccents: false },
      typed: "cafe",
      correct: "Café",
      isMatch: true,
    },
    {
      name: "accents count",
      options: {},
      typed: "cafe",
      correct: "café",
      isMatch: false,
    },
    {
      name: "punctuation ignored",
      options: { matchPunctuation: false },
      typed: "hola",
      correct: "¡Hola!",
      isMatch: true,
    },
    {
      name: "punctuation counts",
      options: {},
      typed: "hola",
      correct: "¡hola!",
      isMatch: false,
    },
    {
      name: "inner whitespace ignored",
      options: { matchInnerWhitespace: false },
      typed: "la  casa",
      correct: "lacasa",
      isMatch: true,
    },
    {
      name: "inner whitespace counts",
      options: {},
      typed: "la  casa",
      correct: "la casa",
      isMatch: false,
    },
  ])("$name: $typed against $correct matches: $isMatch", ({ options, typed, correct, isMatch }) => {
    expect(
      diffTypedAnswer(typed, correct, {
        ...TYPED_ANSWER_DEFAULTS,
        ...options,
      }).isMatch,
    ).toBe(isMatch);
  });

  it.each([
    {
      name: "an extra character",
      options: {},
      typed: "casas",
      correct: "casa",
      segments: [
        ["casa", "same"],
        ["s", "extra"],
      ],
    },
    {
      name: "a missing character",
      options: {},
      typed: "cas",
      correct: "casa",
      segments: [
        ["cas", "same"],
        ["a", "missing"],
      ],
    },
    {
      name: "a wrong character",
      options: {},
      typed: "cesa",
      correct: "casa",
      segments: [
        ["c", "same"],
        ["e", "wrong"],
        ["sa", "same"],
      ],
    },
    {
      name: "a blank answer",
      options: {},
      typed: " ",
      correct: "casa",
      segments: [["casa", "missing"]],
    },
    {
      name: "an empty correct value",
      options: {},
      typed: "casa",
      correct: "",
      segments: [["casa", "extra"]],
    },
    {
      name: "case the options ignore",
      options: {},
      typed: "CASAs",
      correct: "casa",
      segments: [
        ["CASA", "same"],
        ["s", "extra"],
      ],
    },
    {
      name: "punctuation the options ignore",
      options: { matchPunctuation: false },
      typed: "¡holq!",
      correct: "hola",
      segments: [
        ["¡hol", "same"],
        ["q", "wrong"],
        ["!", "same"],
      ],
    },
    {
      name: "a wrong word",
      options: { diff: "word" },
      typed: "la casa roja",
      correct: "la casa azul",
      segments: [
        ["la casa ", "same"],
        ["roja", "wrong"],
      ],
    },
    {
      name: "a missing word",
      options: { diff: "word" },
      typed: "la roja",
      correct: "la casa roja",
      segments: [
        ["la", "same"],
        [" casa", "missing"],
        [" roja", "same"],
      ],
    },
    {
      name: "a miss too long to align, as a whole",
      options: {},
      typed: "a".repeat(1001),
      correct: "b".repeat(1001),
      segments: [["a".repeat(1001), "wrong"]],
    },
    {
      name: "no diff",
      options: { diff: "off" },
      typed: "cesa",
      correct: "casa",
      segments: [["cesa", "wrong"]],
    },
    {
      name: "a match",
      options: {},
      typed: " Casa ",
      correct: "casa",
      segments: [["Casa", "same"]],
    },
  ] as const)("marks $name", ({ options, typed, correct, segments }) => {
    expect(diffTypedAnswer(typed, correct, { ...TYPED_ANSWER_DEFAULTS, ...options }).segments).toEqual(
      segments.map(([text, kind]) => ({ text, kind })),
    );
  });
});

const CARD = {
  id: "01900000-0000-7000-8000-000000000007",
  state: 2,
  dueAt: new Date("2026-01-12T12:00:00.000Z"),
  stability: 4.5,
  stabilityFast: 0,
  difficulty: 2.25,
  scheduledDays: 2,
  learningSteps: 0,
  reps: 1,
  lapses: 0,
  lastReviewedAt: new Date("2026-01-10T12:00:00.000Z"),
};

const REVIEW = {
  cardId: CARD.id,
  rating: 3,
  state: 2,
  dueAt: new Date("2026-01-12T12:00:00.000Z"),
  lastReviewedAt: null,
  reviewedAt: new Date("2026-01-12T12:00:00.000Z"),
  stability: 4.5,
  stabilityFast: 0,
  difficulty: 2.25,
  scheduledDays: 2,
  learningSteps: 0,
  time: 1250,
  isIgnored: false,
};

const OTHER_CARD_ID = "01900000-0000-7000-8000-000000000008";

// Twin of `crates/koloda/tests/domain/lessons_result_tests.rs`.
describe("parseLessonResult", () => {
  it("returns the parsed card and review", () => {
    expect(parseLessonResult({ card: CARD, review: REVIEW })).toEqual({ card: CARD, review: REVIEW });
  });

  it("rejects a review whose cardId does not match the card", () => {
    // WHY: both entities are individually valid; only their id link is broken.
    expect(() => parseLessonResult({ card: CARD, review: { ...REVIEW, cardId: OTHER_CARD_ID } })).toThrow(
      expect.objectContaining({
        code: "validation.lessons.result.card-review-mismatch",
      } satisfies Partial<AppError>),
    );
  });

  it("reports a card field error before a broken link", () => {
    // WHY: Rust checks the card, then the review, then their link; the web must return the same code.
    expect(() =>
      parseLessonResult({ card: { ...CARD, reps: -1 }, review: { ...REVIEW, cardId: OTHER_CARD_ID } }),
    ).toThrow(
      expect.objectContaining({ issues: [expect.objectContaining({ message: "validation.cards-progress.reps" })] }),
    );
  });
});

describe("getLessonLayoutItems", () => {
  const FRONT = { id: "front", title: "Front", type: "text", isRequired: true } as const;
  const BACK = { id: "back", title: "Back", type: "text", isRequired: false } as const;
  const template: LessonTemplate = {
    id: "template",
    layouts: [
      {
        id: "forward",
        items: [
          { field: FRONT, operation: "display" },
          { field: BACK, operation: "reveal" },
        ],
      },
      {
        id: "backward",
        items: [
          { field: BACK, operation: "display" },
          { field: FRONT, operation: "type" },
        ],
      },
    ],
  };

  it("gives a card its own layout's items", () => {
    expect(getLessonLayoutItems(template, { layoutId: "backward" })).toEqual(template.layouts[1]!.items);
  });

  it("gives a card whose layout the template lacks the first layout's items", () => {
    expect(getLessonLayoutItems(template, { layoutId: "gone" })).toEqual(template.layouts[0]!.items);
  });
});

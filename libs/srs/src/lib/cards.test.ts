import { SEED_TEMPLATE_TYPE_BACK_FIELD_ID, SEED_TEMPLATE_TYPE_FRONT_FIELD_ID } from "@koloda/app";
import { Rating, State } from "ts-fsrs";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FSRS_ALGORITHM } from "./algorithms-fsrs";
import type { FSRSCard } from "./algorithms-fsrs";
import type { Algorithm } from "./algorithms";
import { createCardFromCardFSRS, createUpdateCardProgress, getCardGrades } from "./cards";
import type { Card } from "./cards";

const DEFAULT_DATE = new Date("2024-01-01T00:00:00.000Z");

const ID = "01900000-0000-7000-8000-000000000001";

function createCard(overrides: Partial<Card> = {}): Card {
  return {
    id: ID,
    entryId: ID,
    layoutId: ID,
    clozeNumber: 0,
    deckId: ID,
    templateId: ID,
    content: {
      [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: "Question" },
      [SEED_TEMPLATE_TYPE_BACK_FIELD_ID]: { text: "Answer" },
    },
    tags: [],
    state: 0,
    dueAt: null,
    stability: 0,
    stabilityFast: 0,
    difficulty: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    isSuspended: false,
    createdAt: DEFAULT_DATE,
    updatedAt: null,
    ...overrides,
  };
}

function createAlgorithm(overrides: Partial<Algorithm> = {}): Algorithm {
  return {
    id: ID,
    title: "FSRS",
    content: structuredClone(DEFAULT_FSRS_ALGORITHM),
    createdAt: DEFAULT_DATE,
    updatedAt: null,
    ...overrides,
  };
}

describe("getCardGrades", () => {
  it("returns 4 grades in [Again, Hard, Good, Easy] order", () => {
    vi.useFakeTimers();
    vi.setSystemTime(DEFAULT_DATE);

    const card = createCard();
    const algorithm = createAlgorithm();
    const grades = getCardGrades(card, algorithm);

    expect(grades).toHaveLength(4);
    expect(grades[0].revlog.rating).toBe(Rating.Again);
    expect(grades[1].revlog.rating).toBe(Rating.Hard);
    expect(grades[2].revlog.rating).toBe(Rating.Good);
    expect(grades[3].revlog.rating).toBe(Rating.Easy);

    vi.useRealTimers();
  });

  it("grades a review card from its own stability and last review", () => {
    vi.useFakeTimers();
    vi.setSystemTime(DEFAULT_DATE);

    const card = createCard({
      state: State.Review,
      dueAt: DEFAULT_DATE,
      stability: 10,
      stabilityFast: 4,
      difficulty: 5,
      scheduledDays: 10,
      reps: 3,
      lastReviewedAt: new Date("2023-12-22T00:00:00.000Z"),
    });
    const algorithm = createAlgorithm({ content: { ...DEFAULT_FSRS_ALGORITHM, isFuzzEnabled: false } });
    const [, , good] = getCardGrades(card, algorithm);

    // WHY: with fuzz off FSRS-7 keeps the fractional interval, and the due time is that many 24-hour days on.
    expect(good.card.state).toBe(State.Review);
    expect(good.card.scheduledDays).toBeCloseTo(43.0604331, 6);
    expect(+good.card.dueAt - +DEFAULT_DATE).toBeCloseTo(good.card.scheduledDays * 86_400_000, -1);

    vi.useRealTimers();
  });

  it("grades at the last review when the clock is before it", () => {
    vi.useFakeTimers();
    const lastReviewedAt = new Date(DEFAULT_DATE.getTime() + 3_600_000);
    const card = createCard({
      state: State.Review,
      dueAt: new Date(DEFAULT_DATE.getTime() + 10 * 86_400_000),
      stability: 10,
      stabilityFast: 4,
      difficulty: 5,
      scheduledDays: 10,
      reps: 3,
      lastReviewedAt,
    });

    vi.setSystemTime(DEFAULT_DATE);
    const grades = getCardGrades(card, createAlgorithm());
    vi.setSystemTime(lastReviewedAt);

    expect(grades).toEqual(getCardGrades(card, createAlgorithm()));
    expect(grades[2].revlog.reviewTime).toEqual(lastReviewedAt);
    vi.useRealTimers();
  });

  it("grades a learning card from its own learning step", () => {
    vi.useFakeTimers();
    vi.setSystemTime(DEFAULT_DATE);

    const card = createCard({
      state: State.Learning,
      dueAt: DEFAULT_DATE,
      stability: 0.1,
      stabilityFast: 0.05,
      difficulty: 8,
      learningSteps: 1,
      reps: 2,
      lastReviewedAt: new Date("2023-12-31T23:50:00.000Z"),
    });
    const algorithm = createAlgorithm({
      content: {
        ...DEFAULT_FSRS_ALGORITHM,
        isFuzzEnabled: false,
        learningSteps: [
          [1, "m"],
          [10, "m"],
          [1, "h"],
        ],
      },
    });
    const [, , good] = getCardGrades(card, algorithm);

    // WHY: three steps, because with two a learning card graduates on Good from step 1. A weak memory keeps the
    // model under the steps. From step 1, Good waits one hour at step 2; from step 0 it would wait ten minutes.
    expect(good.card.state).toBe(State.Learning);
    expect(good.card.learningStep).toBe(2);
    expect(good.card.dueAt).toEqual(new Date("2024-01-01T01:00:00.000Z"));

    vi.useRealTimers();
  });
});

const GRADED_CARD: FSRSCard = {
  cardId: ID,
  state: State.Learning,
  scheduleStatus: "learning",
  dueAt: new Date("2024-01-03T00:00:00.000Z"),
  lastReviewAt: new Date("2024-01-01T00:00:00.000Z"),
  stability: 2.5,
  stabilityFast: 1.75,
  difficulty: 4.2,
  scheduledDays: 0.5,
  learningStep: 2,
  reps: 1,
  lapses: 0,
};

describe("createCardFromCardFSRS", () => {
  it("keeps the session card's identity and content and takes the graded progress", () => {
    const card = createCard();

    expect(createCardFromCardFSRS(card, GRADED_CARD)).toEqual({
      ...card,
      state: State.Learning,
      dueAt: new Date("2024-01-03T00:00:00.000Z"),
      lastReviewedAt: new Date("2024-01-01T00:00:00.000Z"),
      stability: 2.5,
      stabilityFast: 1.75,
      difficulty: 4.2,
      scheduledDays: 0.5,
      learningSteps: 2,
      reps: 1,
      lapses: 0,
    });
  });
});

describe("createUpdateCardProgress", () => {
  const CARD_ID = "01900000-0000-7000-8000-000000000009";

  // INVARIANT: Twin of koloda `cards_progress_tests.rs` UpdateCardProgress shape pins — the submit
  // payload must carry exactly the fields the Rust struct deserializes, nothing more.
  it("maps the graded FSRS card to exactly the submit progress fields", () => {
    expect(createUpdateCardProgress(CARD_ID, GRADED_CARD)).toEqual({
      id: CARD_ID,
      state: 1,
      dueAt: new Date("2024-01-03T00:00:00.000Z"),
      stability: 2.5,
      stabilityFast: 1.75,
      difficulty: 4.2,
      scheduledDays: 0.5,
      learningSteps: 2,
      reps: 1,
      lapses: 0,
      lastReviewedAt: new Date("2024-01-01T00:00:00.000Z"),
    });
  });
});

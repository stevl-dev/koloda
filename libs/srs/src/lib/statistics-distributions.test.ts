import { describe, expect, it } from "vitest";
import type { Statistics, StatisticsReviewCard } from "./statistics";
import { getCardDistributions } from "./statistics-distributions";

const DAY_MS = 86_400_000;
const NOW = new Date(Date.UTC(2024, 2, 31, 12));

// Two valid FSRS-7 weight sets: ts-fsrs's defaults, and the weights the shared repo cases seed.
const DEFAULT_WEIGHTS =
  "0.1104,2.2395,3.9221,11.7841,6.1686,0.6457,3.6807,1.9795,0,1.3826,0.7024,0.5999,0.8146,0.6398,1,1.3207,0.6707," +
  "3.8668,0.4416,0.0934,1.8631,0.6162,1.0869,0.1567,0.0801,0.2421,0.9464,0.1433,0.7145,0,0.5667,0.3734,0.5333,0.3048";
const SEEDED_WEIGHTS =
  "0.2,2.3,4,12,6.2,0.65,3.7,2,0.01,1.4,0.7,0.6,0.8,0.64,1,1.32,0.67,3.87,0.44,0.09,1.86,0.62,1.09,0.16,0.08,0.24," +
  "0.95,0.14,0.71,0.01,0.57,0.37,0.53,0.3";

function card(fields: Partial<StatisticsReviewCard> = {}): StatisticsReviewCard {
  return {
    scheduledDays: 10,
    stability: 10,
    stabilityFast: 10,
    difficulty: 5,
    lastReviewedAt: new Date(NOW.getTime() - 10 * DAY_MS),
    algorithmId: "seeded",
    ...fields,
  };
}

function statistics(reviewCards: StatisticsReviewCard[]): Statistics {
  return {
    today: "2024-03-31",
    days: [],
    hours: [],
    added: [],
    cards: { new: 0, learning: 0, relearning: 0, review: reviewCards.length, young: 0, mature: 0, suspended: 0 },
    forecast: [],
    desiredRetention: null,
    overdue: 0,
    reviewCards,
    algorithms: [
      { id: "default", weights: DEFAULT_WEIGHTS },
      { id: "seeded", weights: SEEDED_WEIGHTS },
    ],
  };
}

function counts(bins: { from: number; count: number }[]) {
  return Object.fromEntries(bins.filter(({ count }) => count > 0).map(({ from, count }) => [from, count]));
}

describe("card distributions", () => {
  it("puts a value on a bin's lower bound in that bin, and one just below it in the previous bin", () => {
    const { interval } = getCardDistributions(
      statistics([card({ scheduledDays: 21 }), card({ scheduledDays: 20.9 }), card({ scheduledDays: 0.2 })]),
      NOW,
    );

    expect(counts(interval.bins)).toEqual({ 0: 1, 14: 1, 21: 1 });
    expect(interval.bins.find(({ from }) => from === 14)?.to).toBe(21);
  });

  it("counts intervals past the last bound in an open last bin", () => {
    const { interval } = getCardDistributions(statistics([card({ scheduledDays: 5000 })]), NOW);

    expect(interval.bins.at(-1)).toEqual({ from: 730, to: null, count: 1 });
  });

  it("reads difficulty as a percent of 1 to 10, with 10 in the last bin", () => {
    const { difficulty } = getCardDistributions(
      statistics([card({ difficulty: 1 }), card({ difficulty: 10 }), card({ difficulty: 5.5 })]),
      NOW,
    );

    expect(counts(difficulty.bins)).toEqual({ 0: 1, 50: 1, 90: 1 });
    expect(difficulty.bins.at(-1)?.to).toBe(100);
    expect(difficulty.average).toBeCloseTo(50, 6);
  });

  it("computes retrievability with the FSRS-7 curve at the time since the last review", () => {
    const { retrievability } = getCardDistributions(statistics([card()]), NOW);

    expect(retrievability.average).toBeCloseTo(91.4984, 3);
    expect(counts(retrievability.bins)).toEqual({ 90: 1 });
  });

  it("computes each card's retrievability with its own deck's preset", () => {
    const { retrievability } = getCardDistributions(
      statistics([card({ algorithmId: "seeded" }), card({ algorithmId: "default" })]),
      NOW,
    );

    // Seeded weights give 91.4984% and the defaults 91.0059% for the same card ten days after its review.
    expect(retrievability.average).toBeCloseTo((91.4984 + 91.0059) / 2, 3);
  });

  it("leaves a card never reviewed out of retrievability but not out of the other distributions", () => {
    const { interval, retrievability } = getCardDistributions(statistics([card({ lastReviewedAt: null })]), NOW);

    expect(counts(interval.bins)).toEqual({ 10: 1 });
    expect(retrievability.average).toBeNull();
    expect(counts(retrievability.bins)).toEqual({});
  });
});

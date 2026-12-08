import { clipFSRS7Parameters, curve } from "ts-fsrs/models/fsrs-7";
import type { Statistics } from "./statistics";

// Distributions over the cards in review state now. TS only: the hosts return the cards' memory states,
// and retrievability comes from ts-fsrs, the library that schedules them.

const DAY_MS = 86_400_000;

/** Lower bounds of the interval and stability bins, in days; the last bin has no upper bound. */
export const DISTRIBUTION_DAY_BINS = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 180, 365, 730];

/** Lower bounds of the difficulty and retrievability bins, in percent; the last bin ends at 100. */
export const DISTRIBUTION_PERCENT_BINS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90];

/** `to` is the next bin's lower bound, or null for an open last bin. */
export type StatisticsBin = { from: number; to: number | null; count: number };

export type StatisticsDistribution = { bins: StatisticsBin[]; average: number | null };

function distribute(values: readonly number[], bounds: readonly number[], end: number | null): StatisticsDistribution {
  const bins = bounds.map((from, index) => ({ from, to: bounds[index + 1] ?? end, count: 0 }));
  for (const value of values) {
    const next = bounds.findIndex((from) => value < from);
    // WHY: a value below the first bound, such as a negative input, counts in the first bin.
    bins[next === -1 ? bins.length - 1 : Math.max(next - 1, 0)].count += 1;
  }
  const average = values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
  return { bins, average };
}

/**
 * Interval and stability in days, difficulty and retrievability in percent.
 * Difficulty runs from 1 to 10 and reads as a percent of that range, as Anki shows it.
 * Retrievability is each card's own, at `now`, with its own deck's preset; a card never reviewed has none.
 */
export function getCardDistributions({ reviewCards, algorithms }: Statistics, now: Date) {
  const weights = new Map(
    algorithms.map(({ id, weights }) => [id, clipFSRS7Parameters(weights.split(",").map(Number))]),
  );
  const retrievability: number[] = [];
  for (const card of reviewCards) {
    const cardWeights = weights.get(card.algorithmId);
    if (!cardWeights || card.lastReviewedAt === null) continue;
    const elapsedDays = Math.max(0, now.getTime() - card.lastReviewedAt.getTime()) / DAY_MS;
    retrievability.push(curve(cardWeights, elapsedDays, card).retrievability * 100);
  }

  return {
    interval: distribute(
      reviewCards.map(({ scheduledDays }) => scheduledDays),
      DISTRIBUTION_DAY_BINS,
      null,
    ),
    stability: distribute(
      reviewCards.map(({ stability }) => stability),
      DISTRIBUTION_DAY_BINS,
      null,
    ),
    difficulty: distribute(
      reviewCards.map(({ difficulty }) => ((difficulty - 1) / 9) * 100),
      DISTRIBUTION_PERCENT_BINS,
      100,
    ),
    retrievability: distribute(retrievability, DISTRIBUTION_PERCENT_BINS, 100),
  };
}

export type StatisticsDistributions = ReturnType<typeof getCardDistributions>;

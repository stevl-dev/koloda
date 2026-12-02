import type { Statistics, StatisticsDay, StatisticsForecastDay } from "@koloda/srs";

const DAY_MS = 86_400_000;

function isoDate(offsetDays: number) {
  return new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

// WHY: a fixed wave, not random numbers, so the catalog shows the same charts on every load.
function wave(index: number, scale: number) {
  return Math.max(0, Math.round((Math.sin(index * 0.9) + Math.sin(index * 0.23) + 1.1) * scale));
}

function sampleDay(daysAgo: number): StatisticsDay | null {
  // WHY: every fifth day has no reviews, so the heatmap and streaks show gaps.
  if (daysAgo % 5 === 3) return null;
  const review = wave(daysAgo, 18);
  const reviewAgain = Math.round(review * 0.12);
  const learning = wave(daysAgo + 2, 4);
  const relearning = reviewAgain;
  const isNewDay = daysAgo < 120;
  const fresh = isNewDay ? wave(daysAgo + 5, 5) : 0;
  const total = fresh + learning + relearning + review;
  const again = reviewAgain + Math.round(learning * 0.3);
  const easy = Math.round(total * 0.15);
  const hard = Math.round(total * 0.1);
  return {
    date: isoDate(-daysAgo),
    new: fresh,
    learning,
    relearning,
    review,
    again,
    hard,
    good: Math.max(0, total - again - hard - easy),
    easy,
    reviewAgain,
    time: total * 8_500,
  };
}

const SAMPLE_DAYS = Array.from({ length: 400 }, (_, index) => sampleDay(399 - index)).filter(
  (day): day is StatisticsDay => day !== null && day.new + day.learning + day.relearning + day.review > 0,
);

const SAMPLE_FORECAST: StatisticsForecastDay[] = Array.from({ length: 30 }, (_, index) => ({
  date: isoDate(index),
  count: wave(index + 7, 14),
})).filter(({ count }) => count > 0);

export function sampleStatistics(deckId?: string): Statistics {
  return {
    today: isoDate(0),
    days: SAMPLE_DAYS,
    cards: { new: 140, learning: 12, relearning: 6, review: 860, young: 310, mature: 550 },
    forecast: SAMPLE_FORECAST,
    desiredRetention: deckId ? 90 : null,
  };
}

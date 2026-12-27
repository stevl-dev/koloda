import type {
  Statistics,
  StatisticsAddedDay,
  StatisticsDay,
  StatisticsForecastDay,
  StatisticsHour,
} from "./statistics";

// What each Statistics section draws, derived from the host's per-day aggregates. TS only: no host computes these.
// Dates are learning-day names (`YYYY-MM-DD`), not instants, so arithmetic on them runs in UTC.
// INVARIANT: imports nothing at runtime. The desktop main process loads it through `@koloda/srs/statistics-views`,
// where the package root's Lingui macros would not run.

export const STATISTICS_PERIODS = ["month", "quarter", "year", "all"] as const;

export type StatisticsPeriod = (typeof STATISTICS_PERIODS)[number];

export type StatisticsBucket = "day" | "week" | "month";

/** How far ahead the forecast looks; each span covers as many learning days as the period of its name. */
export const FORECAST_SPANS = ["month", "quarter", "year"] as const;

export type StatisticsForecastSpan = (typeof FORECAST_SPANS)[number];

const PERIOD_DAYS = { month: 30, quarter: 90, year: 365, all: null } as const satisfies Record<
  StatisticsPeriod,
  number | null
>;

const PERIOD_BUCKETS: Record<StatisticsPeriod, StatisticsBucket> = {
  month: "day",
  quarter: "day",
  year: "week",
  all: "month",
};

export const HEATMAP_DAYS = 365;

const DAY_MS = 86_400_000;

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function emptyStatisticsDay(date: string): StatisticsDay {
  return {
    date,
    new: 0,
    learning: 0,
    relearning: 0,
    review: 0,
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
    newAgain: 0,
    newHard: 0,
    newGood: 0,
    newEasy: 0,
    learningAgain: 0,
    learningHard: 0,
    learningGood: 0,
    learningEasy: 0,
    relearningAgain: 0,
    relearningHard: 0,
    relearningGood: 0,
    relearningEasy: 0,
    reviewAgain: 0,
    reviewHard: 0,
    reviewGood: 0,
    reviewEasy: 0,
    time: 0,
  };
}

export function reviewCount(day: StatisticsDay) {
  return day.new + day.learning + day.relearning + day.review;
}

/** The first learning day a period covers, ending on `today`; for all time, the first day with reviews. */
export function getPeriodStart(days: readonly StatisticsDay[], period: StatisticsPeriod, today: string) {
  const length = PERIOD_DAYS[period];
  if (length !== null) return addDays(today, 1 - length);
  return days[0]?.date ?? today;
}

/** The days with reviews inside a period, which ends on `today` even when a synced review falls on a later day. */
export function getPeriodDays(days: readonly StatisticsDay[], period: StatisticsPeriod, today: string) {
  const start = getPeriodStart(days, period, today);
  return days.filter(({ date }) => date >= start && date <= today);
}

export function getPeriodBucket(period: StatisticsPeriod) {
  return PERIOD_BUCKETS[period];
}

/** Every learning day from `from` to `to`, both included, with empty days filled in. */
export function fillDays(days: readonly StatisticsDay[], from: string, to: string) {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const filled: StatisticsDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    filled.push(byDate.get(date) ?? emptyStatisticsDay(date));
  }
  return filled;
}

function bucketStart(date: string, bucket: StatisticsBucket) {
  if (bucket === "day") return date;
  if (bucket === "month") return `${date.slice(0, 7)}-01`;
  // WHY: weeks start on Monday; `getUTCDay` is 0 on Sunday.
  const weekday = (new Date(Date.parse(date)).getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
}

type CountKey = Exclude<keyof StatisticsDay, "date">;

const COUNT_KEYS = (Object.keys(emptyStatisticsDay("")) as (keyof StatisticsDay)[]).filter(
  (key): key is CountKey => key !== "date",
);

/** Sums consecutive days into buckets, each named by its first date. `days` must be ordered by date. */
export function rollUpDays(days: readonly StatisticsDay[], bucket: StatisticsBucket) {
  const buckets: StatisticsDay[] = [];
  for (const day of days) {
    const date = bucketStart(day.date, bucket);
    let current = buckets[buckets.length - 1];
    if (current?.date !== date) {
      current = emptyStatisticsDay(date);
      buckets.push(current);
    }
    for (const key of COUNT_KEYS) current[key] += day[key];
  }
  return buckets;
}

/**
 * Cards coming due over the span from `today`, with empty days filled in.
 * Summed into the buckets the period of the same name uses, so a year sums weeks starting on Monday.
 */
export function getForecastBuckets(
  forecast: readonly StatisticsForecastDay[],
  today: string,
  span: StatisticsForecastSpan,
) {
  return sumCountsIntoBuckets(forecast, today, addDays(today, PERIOD_DAYS[span] - 1), PERIOD_BUCKETS[span]);
}

/**
 * Cards added over the period ending on `today`, with empty days filled in, summed as the activity bars are.
 * All time starts at the first review or the first card added, whichever came first.
 */
export function getAddedBuckets(
  added: readonly StatisticsAddedDay[],
  days: readonly StatisticsDay[],
  period: StatisticsPeriod,
  today: string,
) {
  const start = getPeriodStart(days, period, today);
  const firstAdded = added[0]?.date;
  const from = period === "all" && firstAdded !== undefined && firstAdded < start ? firstAdded : start;
  return sumCountsIntoBuckets(added, from, today, PERIOD_BUCKETS[period]);
}

function sumCountsIntoBuckets(
  counts: readonly { date: string; count: number }[],
  from: string,
  to: string,
  bucket: StatisticsBucket,
) {
  const byDate = new Map(counts.map(({ date, count }) => [date, count]));
  const buckets: { date: string; count: number }[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const start = bucketStart(date, bucket);
    let current = buckets[buckets.length - 1];
    if (current?.date !== start) {
      current = { date: start, count: 0 };
      buckets.push(current);
    }
    current.count += byDate.get(date) ?? 0;
  }
  return buckets;
}

/** Reviews of cards in review state, and how many of them were recalled; `rate` is null when there were none. */
export function getRetention(days: readonly StatisticsDay[]) {
  const reviewed = days.reduce((sum, day) => sum + day.review, 0);
  const recalled = reviewed - days.reduce((sum, day) => sum + day.reviewAgain, 0);
  return { reviewed, recalled, rate: reviewed === 0 ? null : recalled / reviewed };
}

/** Grades given per state the card was in before the grade, summed over `days`. */
export function getGradesByState(days: readonly StatisticsDay[]) {
  const total = (key: CountKey) => days.reduce((sum, day) => sum + day[key], 0);
  return {
    new: { again: total("newAgain"), hard: total("newHard"), good: total("newGood"), easy: total("newEasy") },
    learning: {
      again: total("learningAgain"),
      hard: total("learningHard"),
      good: total("learningGood"),
      easy: total("learningEasy"),
    },
    relearning: {
      again: total("relearningAgain"),
      hard: total("relearningHard"),
      good: total("relearningGood"),
      easy: total("relearningEasy"),
    },
    review: {
      again: total("reviewAgain"),
      hard: total("reviewHard"),
      good: total("reviewGood"),
      easy: total("reviewEasy"),
    },
  };
}

export function getGrades(days: readonly StatisticsDay[]) {
  return days.reduce(
    (sum, day) => ({
      again: sum.again + day.again,
      hard: sum.hard + day.hard,
      good: sum.good + day.good,
      easy: sum.easy + day.easy,
    }),
    { again: 0, hard: 0, good: 0, easy: 0 },
  );
}

/**
 * Reviews per local hour of the day over the learning days from `from` to `to`, every hour from 0 to 23 included.
 * `rate` is the true retention of the hour's reviews of cards in review state, null when it had none.
 */
export function getHourlyBreakdown(hours: readonly StatisticsHour[], from: string, to: string) {
  const breakdown = Array.from({ length: 24 }, (_, hour) => ({ hour, reviews: 0, review: 0, reviewAgain: 0 }));
  for (const row of hours) {
    if (row.date < from || row.date > to) continue;
    const sum = breakdown[row.hour];
    sum.reviews += row.reviews;
    sum.review += row.review;
    sum.reviewAgain += row.reviewAgain;
  }
  return breakdown.map((sum) => ({
    ...sum,
    rate: sum.review === 0 ? null : (sum.review - sum.reviewAgain) / sum.review,
  }));
}

/** Total time in milliseconds and the average per review; `average` is null when there were no reviews. */
export function getTimeSpent(days: readonly StatisticsDay[]) {
  const total = days.reduce((sum, day) => sum + day.time, 0);
  const reviews = days.reduce((sum, day) => sum + reviewCount(day), 0);
  return { total, average: reviews === 0 ? null : total / reviews };
}

/**
 * Consecutive learning days with reviews.
 * The current streak ends today, or yesterday while today has no reviews yet, so the day is not lost before it ends.
 */
export function getStreaks(days: readonly StatisticsDay[], today: string) {
  const dates = new Set(days.filter((day) => reviewCount(day) > 0).map((day) => day.date));

  let current = 0;
  for (let date = dates.has(today) ? today : addDays(today, -1); dates.has(date); date = addDays(date, -1)) {
    current += 1;
  }

  let longest = 0;
  let run = 0;
  let previous: string | undefined;
  for (const date of [...dates].sort()) {
    run = previous !== undefined && addDays(previous, 1) === date ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }

  return { current, longest };
}

/** The last `HEATMAP_DAYS` learning days up to `today`, empty days included, valued by their review count. */
export function getHeatmapDays(days: readonly StatisticsDay[], today: string) {
  return fillDays(days, addDays(today, 1 - HEATMAP_DAYS), today).map((day) => ({
    date: day.date,
    value: reviewCount(day),
  }));
}

/** The figures of every section for one period, without per-day rows: what the assistant reads. */
export function summarizeStatistics(statistics: Statistics, period: StatisticsPeriod) {
  const { days, today, forecast, overdue, added, cards, desiredRetention } = statistics;
  const inPeriod = getPeriodDays(days, period, today);
  const reviews = inPeriod.reduce(
    (sum, day) => ({
      new: sum.new + day.new,
      learning: sum.learning + day.learning,
      relearning: sum.relearning + day.relearning,
      review: sum.review + day.review,
    }),
    { new: 0, learning: 0, relearning: 0, review: 0 },
  );
  const dueWithin = (count: number) =>
    forecast.filter(({ date }) => date < addDays(today, count)).reduce((sum, day) => sum + day.count, 0);

  return {
    period,
    from: getPeriodStart(days, period, today),
    today,
    reviews: { ...reviews, total: reviews.new + reviews.learning + reviews.relearning + reviews.review },
    daysStudied: inPeriod.filter((day) => reviewCount(day) > 0).length,
    streaks: getStreaks(days, today),
    retention: getRetention(inPeriod),
    desiredRetention,
    grades: getGrades(inPeriod),
    time: getTimeSpent(inPeriod),
    due: { overdue, today: dueWithin(1), next7Days: dueWithin(7), next30Days: dueWithin(30) },
    cardsAdded: getAddedBuckets(added, days, period, today).reduce((sum, { count }) => sum + count, 0),
    cards,
  };
}

export type StatisticsSummary = ReturnType<typeof summarizeStatistics>;

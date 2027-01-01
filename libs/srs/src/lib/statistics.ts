import { Rating, State } from "ts-fsrs";
import { getLearningDayRangeAt } from "./reviews";
import { emptyStatisticsDay } from "./statistics-views";

// Statistics aggregates over the review log and card scheduling — mirrors Rust `domain/statistics.rs`.
// A review belongs to the learning day of its `createdAt`, as today's review totals count it
// (LEARNING-SETTINGS.md §Learning Day), so the statistics' today equals the Dashboard's.
// A learning day is named by the local calendar date its window starts on.

export const MATURE_INTERVAL_DAYS = 21;
export const FORECAST_DAYS = 365;

/** `withSubdecks` with `deckId` also counts every deck below it. */
export type GetStatisticsData = { deckId?: string; withSubdecks?: boolean };

/** The review columns statistics read; `state` is the card's state before the grade. */
export type StatisticsReview = {
  createdAt: number;
  state: number;
  rating: number;
  time: number;
};

export type StatisticsDay = {
  /** Local calendar date the learning day starts on, `YYYY-MM-DD`. */
  date: string;
  new: number;
  learning: number;
  relearning: number;
  review: number;
  again: number;
  hard: number;
  good: number;
  easy: number;
  newAgain: number;
  newHard: number;
  newGood: number;
  newEasy: number;
  learningAgain: number;
  learningHard: number;
  learningGood: number;
  learningEasy: number;
  relearningAgain: number;
  relearningHard: number;
  relearningGood: number;
  relearningEasy: number;
  /** Reviews of cards in review state graded Again; retention counts the other review-state reviews as recalled. */
  reviewAgain: number;
  reviewHard: number;
  reviewGood: number;
  reviewEasy: number;
  /** Summed time spent, in milliseconds. */
  time: number;
};

export type StatisticsCards = {
  new: number;
  learning: number;
  relearning: number;
  review: number;
  young: number;
  mature: number;
  /** Suspended cards, whatever their state; the other counts leave them out. */
  suspended: number;
};

/** The reviews of one local hour of the day within one learning day. */
export type StatisticsHour = {
  /** The learning day, named as `StatisticsDay["date"]`. */
  date: string;
  /** Local hour of the day, 0 to 23; a repeated hour at a daylight saving change counts as one. */
  hour: number;
  reviews: number;
  /** Reviews of cards in review state, and those of them graded Again, as `StatisticsDay` counts them. */
  review: number;
  reviewAgain: number;
};

/** The cards created on one learning day that still exist. */
export type StatisticsAddedDay = { date: string; count: number };

export type StatisticsForecastDay = { date: string; count: number };

/** A card in review state with its memory state, which the distributions bin and compute retrievability from. */
export type StatisticsReviewCard = {
  scheduledDays: number;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  lastReviewedAt: Date | null;
  /** The preset of the card's deck, one of `Statistics["algorithms"]`. */
  algorithmId: string;
};

export type StatisticsAlgorithm = { id: string; weights: string };

export type Statistics = {
  /** Today's learning day, named as `days` name theirs. */
  today: string;
  /** Learning days with at least one review, oldest first, over all time. */
  days: StatisticsDay[];
  /** Hours with at least one review, oldest first, over all time. */
  hours: StatisticsHour[];
  /** Learning days with at least one card created, oldest first, over all time. */
  added: StatisticsAddedDay[];
  cards: StatisticsCards;
  /** Learning days with cards coming due, from today over `FORECAST_DAYS` days; overdue cards count toward today. */
  forecast: StatisticsForecastDay[];
  /** The preset retention every deck in scope shares, in percent; null for all decks or mixed presets. */
  desiredRetention: number | null;
  /** Cards not new that were due before today's learning day started. */
  overdue: number;
  /** Cards in review state now, ordered by id. */
  reviewCards: StatisticsReviewCard[];
  /** The presets `reviewCards` use, ordered by id. */
  algorithms: StatisticsAlgorithm[];
};

type LearningDay = { date: string; from: number; to: number };

function learningDayAt(instant: number, dayStartsAt: string): LearningDay {
  const range = getLearningDayRangeAt(new Date(instant), dayStartsAt);
  const from = new Date(range.from);
  const date = [
    String(from.getFullYear()).padStart(4, "0"),
    String(from.getMonth() + 1).padStart(2, "0"),
    String(from.getDate()).padStart(2, "0"),
  ].join("-");
  return { date, from: from.getTime(), to: new Date(range.to).getTime() };
}

const STATE_KEYS: Partial<Record<number, "new" | "learning" | "relearning" | "review">> = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Relearning]: "relearning",
  [State.Review]: "review",
};

const RATING_KEYS: Partial<Record<number, "again" | "hard" | "good" | "easy">> = {
  [Rating.Again]: "again",
  [Rating.Hard]: "hard",
  [Rating.Good]: "good",
  [Rating.Easy]: "easy",
};

const STATE_GRADE_KEYS = {
  new: { again: "newAgain", hard: "newHard", good: "newGood", easy: "newEasy" },
  learning: { again: "learningAgain", hard: "learningHard", good: "learningGood", easy: "learningEasy" },
  relearning: { again: "relearningAgain", hard: "relearningHard", good: "relearningGood", easy: "relearningEasy" },
  review: { again: "reviewAgain", hard: "reviewHard", good: "reviewGood", easy: "reviewEasy" },
} as const satisfies Record<
  "new" | "learning" | "relearning" | "review",
  Record<"again" | "hard" | "good" | "easy", keyof StatisticsDay>
>;

/** The date naming the learning day `now` falls in. */
export function learningDayDate(now: Date, dayStartsAt: string) {
  return learningDayAt(now.getTime(), dayStartsAt).date;
}

/** Groups reviews by learning day. `reviews` must be ordered by `createdAt`. */
export function groupReviewsByLearningDay(reviews: readonly StatisticsReview[], dayStartsAt: string) {
  const days: StatisticsDay[] = [];
  let current: LearningDay | undefined;
  let day = emptyStatisticsDay("");

  for (const review of reviews) {
    // WHY: one window lookup per learning day, not per review; the window is exact across DST.
    if (!current || review.createdAt < current.from || review.createdAt >= current.to) {
      current = learningDayAt(review.createdAt, dayStartsAt);
      day = emptyStatisticsDay(current.date);
      days.push(day);
    }

    const stateKey = STATE_KEYS[review.state];
    if (stateKey) day[stateKey] += 1;
    const ratingKey = RATING_KEYS[review.rating];
    if (ratingKey) day[ratingKey] += 1;
    if (stateKey && ratingKey) day[STATE_GRADE_KEYS[stateKey][ratingKey]] += 1;
    day.time += review.time;
  }

  return days;
}

/** Groups reviews by learning day and local hour. `reviews` must be ordered by `createdAt`. */
export function groupReviewsByHour(reviews: readonly StatisticsReview[], dayStartsAt: string) {
  const hours: StatisticsHour[] = [];
  let current: LearningDay | undefined;

  for (const review of reviews) {
    if (!current || review.createdAt < current.from || review.createdAt >= current.to) {
      current = learningDayAt(review.createdAt, dayStartsAt);
    }
    const hour = new Date(review.createdAt).getHours();

    // WHY: reviews come in time order, so a learning day's hours arrive in runs; a repeated hour at a daylight
    // saving change follows its first pass directly and joins its row.
    let row = hours[hours.length - 1];
    if (row?.date !== current.date || row.hour !== hour) {
      row = { date: current.date, hour, reviews: 0, review: 0, reviewAgain: 0 };
      hours.push(row);
    }
    row.reviews += 1;
    if (review.state === State.Review) {
      row.review += 1;
      if (review.rating === Rating.Again) row.reviewAgain += 1;
    }
  }

  return hours;
}

/** Counts created cards per learning day. `createdAts` must be in ascending order. */
export function groupAddedByLearningDay(createdAts: readonly number[], dayStartsAt: string) {
  const added: StatisticsAddedDay[] = [];
  let current: LearningDay | undefined;

  for (const createdAt of createdAts) {
    if (!current || createdAt < current.from || createdAt >= current.to) {
      current = learningDayAt(createdAt, dayStartsAt);
      added.push({ date: current.date, count: 0 });
    }
    added[added.length - 1].count += 1;
  }

  return added;
}

/** Counts due cards per learning day for `FORECAST_DAYS` days from `now`. Overdue cards count toward today. */
export function forecastByLearningDay(dueAts: readonly number[], now: Date, dayStartsAt: string) {
  const windows: LearningDay[] = [];
  let day = learningDayAt(now.getTime(), dayStartsAt);
  for (let index = 0; index < FORECAST_DAYS; index++) {
    windows.push(day);
    day = learningDayAt(day.to, dayStartsAt);
  }

  const counts = windows.map(() => 0);
  for (const dueAt of dueAts) {
    const index = windows.findIndex((window) => dueAt < window.to);
    if (index !== -1) counts[index] += 1;
  }

  return windows.map((window, index) => ({ date: window.date, count: counts[index] })).filter(({ count }) => count > 0);
}

/** Counts the cards due before the learning day `now` falls in started. */
export function countOverdue(dueAts: readonly number[], now: Date, dayStartsAt: string) {
  const today = learningDayAt(now.getTime(), dayStartsAt);
  return dueAts.filter((dueAt) => dueAt < today.from).length;
}

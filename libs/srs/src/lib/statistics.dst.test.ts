import { describe, expect, it } from "vitest";
import {
  countOverdue,
  FORECAST_DAYS,
  forecastByLearningDay,
  groupAddedByLearningDay,
  groupReviewsByHour,
  groupReviewsByLearningDay,
} from "./statistics";
import type { StatisticsReview } from "./statistics";
import { emptyStatisticsDay } from "./statistics-views";

// Twin of Rust `tests/domain/statistics_tests.rs`, in the same America/New_York time zone.
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function review(at: Date, state = 2, rating = 3): StatisticsReview {
  return { createdAt: at.getTime(), state, rating, time: 1000 };
}

function dates(reviews: StatisticsReview[], dayStartsAt: string) {
  return groupReviewsByLearningDay(reviews, dayStartsAt).map(({ date }) => date);
}

describe("statistics learning days", () => {
  it("runs in America/New_York", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("America/New_York");
  });

  it("puts a review before the boundary on the previous learning day", () => {
    const reviews = [review(new Date(2024, 0, 2, 4, 29)), review(new Date(2024, 0, 2, 4, 30))];

    expect(dates(reviews, "04:30")).toEqual(["2024-01-01", "2024-01-02"]);
  });

  it("keeps one learning day across midnight", () => {
    const reviews = [review(new Date(2024, 0, 1, 23, 0)), review(new Date(2024, 0, 2, 1, 0))];

    expect(dates(reviews, "04:00")).toEqual(["2024-01-01"]);
  });

  it("keeps a learning day across the daylight-saving change", () => {
    // America/New_York springs forward on 2024-03-10 at 02:00, so that learning day lasts 23 hours.
    const reviews = [
      review(new Date(2024, 2, 10, 4, 0)),
      review(new Date(2024, 2, 11, 3, 59)),
      review(new Date(2024, 2, 11, 4, 0)),
    ];

    expect(dates(reviews, "04:00")).toEqual(["2024-03-10", "2024-03-11"]);
  });

  it("ends a learning day that starts in the spring-forward gap at the configured time", () => {
    const reviews = [review(new Date(2024, 2, 10, 12, 0)), review(new Date(2024, 2, 11, 2, 45))];

    expect(dates(reviews, "02:30")).toEqual(["2024-03-10", "2024-03-11"]);
  });

  it("counts a day's states, ratings, grades by state, review lapses, and time", () => {
    const at = new Date(2024, 0, 2, 12, 0);
    const reviews = [review(at, 0, 3), review(at, 1, 1), review(at, 3, 2), review(at, 2, 1), review(at, 2, 4)];

    expect(groupReviewsByLearningDay(reviews, "00:00")).toEqual([
      {
        ...emptyStatisticsDay("2024-01-02"),
        new: 1,
        learning: 1,
        relearning: 1,
        review: 2,
        again: 2,
        hard: 1,
        good: 1,
        easy: 1,
        newGood: 1,
        learningAgain: 1,
        relearningHard: 1,
        reviewAgain: 1,
        reviewEasy: 1,
        time: 5000,
      },
    ]);
  });

  it("gives no days for no reviews", () => {
    expect(dates([], "04:00")).toEqual([]);
  });
});

describe("statistics hours", () => {
  it("keeps the local hour and the learning day it falls in", () => {
    const reviews = [
      review(new Date(2024, 0, 2, 22, 10), 2, 1),
      review(new Date(2024, 0, 2, 22, 50), 0, 3),
      review(new Date(2024, 0, 3, 3, 59), 2, 3),
      review(new Date(2024, 0, 3, 4, 0), 2, 3),
    ];

    expect(groupReviewsByHour(reviews, "04:00")).toEqual([
      { date: "2024-01-02", hour: 22, reviews: 2, review: 1, reviewAgain: 1 },
      { date: "2024-01-02", hour: 3, reviews: 1, review: 1, reviewAgain: 0 },
      { date: "2024-01-03", hour: 4, reviews: 1, review: 1, reviewAgain: 0 },
    ]);
  });

  it("counts a repeated hour at the daylight saving change as one", () => {
    const firstPass = new Date(2024, 10, 3, 1, 30);
    const secondPass = new Date(firstPass.getTime() + HOUR_MS);
    expect(secondPass.getHours()).toBe(1);

    expect(groupReviewsByHour([review(firstPass, 2, 3), review(secondPass, 2, 1)], "04:00")).toEqual([
      { date: "2024-11-02", hour: 1, reviews: 2, review: 2, reviewAgain: 1 },
    ]);
  });
});

describe("statistics cards added", () => {
  it("counts cards toward the learning day they were created in", () => {
    const createdAts = [
      new Date(2024, 0, 2, 12, 0).getTime(),
      new Date(2024, 0, 3, 3, 59).getTime(),
      new Date(2024, 0, 3, 4, 0).getTime(),
    ];

    expect(groupAddedByLearningDay(createdAts, "04:00")).toEqual([
      { date: "2024-01-02", count: 2 },
      { date: "2024-01-03", count: 1 },
    ]);
  });
});

describe("statistics forecast", () => {
  it("counts overdue cards toward today", () => {
    const now = new Date(2024, 0, 2, 12, 0);
    const dueAts = [
      now.getTime() - 10 * DAY_MS,
      now.getTime() + HOUR_MS,
      new Date(2024, 0, 3, 3, 59).getTime(),
      new Date(2024, 0, 3, 4, 0).getTime(),
    ];

    expect(forecastByLearningDay(dueAts, now, "04:00")).toEqual([
      { date: "2024-01-02", count: 3 },
      { date: "2024-01-03", count: 1 },
    ]);
  });

  it("leaves out cards due after its last day", () => {
    const now = new Date(2024, 0, 2, 12, 0);
    const lastDayEnd = new Date(2024, 0, 2, 4, 0).getTime() + FORECAST_DAYS * DAY_MS;

    expect(forecastByLearningDay([lastDayEnd - 1, lastDayEnd], now, "04:00")).toEqual([
      { date: "2024-12-31", count: 1 },
    ]);
  });

  it("puts a card months ahead on its learning day across daylight saving", () => {
    const now = new Date(2024, 0, 2, 12, 0);
    const dueAts = [new Date(2024, 6, 19, 3, 59).getTime(), new Date(2024, 6, 19, 4, 0).getTime()];

    expect(forecastByLearningDay(dueAts, now, "04:00")).toEqual([
      { date: "2024-07-18", count: 1 },
      { date: "2024-07-19", count: 1 },
    ]);
  });

  it("ends a learning day that starts in the spring-forward gap at the configured time", () => {
    const dueAts = [new Date(2024, 2, 11, 2, 45).getTime()];

    expect(forecastByLearningDay(dueAts, new Date(2024, 2, 10, 12, 0), "02:30")).toEqual([
      { date: "2024-03-11", count: 1 },
    ]);
  });

  it("counts cards due before today's learning day started as overdue", () => {
    const now = new Date(2024, 0, 2, 12, 0);
    const todayStarts = new Date(2024, 0, 2, 4, 0).getTime();
    const dueAts = [todayStarts - 10 * DAY_MS, todayStarts - 1, todayStarts, now.getTime() - HOUR_MS];

    expect(countOverdue(dueAts, now, "04:00")).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import type { StatisticsDay } from "./statistics";
import {
  addDays,
  emptyStatisticsDay,
  fillDays,
  getAddedBuckets,
  getForecastBuckets,
  getGrades,
  getGradesByState,
  getHeatmapDays,
  getHourlyBreakdown,
  getPeriodDays,
  getPeriodStart,
  getRetention,
  getStreaks,
  getTimeSpent,
  HEATMAP_DAYS,
  rollUpDays,
  summarizeStatistics,
} from "./statistics-views";

function day(date: string, fields: Partial<StatisticsDay> = {}): StatisticsDay {
  return { ...emptyStatisticsDay(date), review: 1, ...fields };
}

describe("addDays", () => {
  it("crosses month and year ends", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2024-12-31", 1)).toBe("2025-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });
});

describe("getPeriodStart", () => {
  it("counts a fixed period back from today, today included", () => {
    expect(getPeriodStart([], "month", "2024-01-30")).toBe("2024-01-01");
    expect(getPeriodStart([], "year", "2024-12-30")).toBe("2024-01-01");
  });

  it("starts all time at the first day with reviews", () => {
    expect(getPeriodStart([day("2023-05-04"), day("2024-01-01")], "all", "2024-01-02")).toBe("2023-05-04");
  });

  it("starts all time today without history", () => {
    expect(getPeriodStart([], "all", "2024-01-02")).toBe("2024-01-02");
  });
});

describe("getPeriodDays", () => {
  const days = [day("2023-12-31"), day("2024-01-01"), day("2024-01-30"), day("2024-01-31")];

  it("keeps the days from the period's start through today", () => {
    expect(getPeriodDays(days, "month", "2024-01-30")).toEqual([day("2024-01-01"), day("2024-01-30")]);
  });

  it("leaves out a day after today for all time too", () => {
    expect(getPeriodDays(days, "all", "2024-01-30")).toEqual([day("2023-12-31"), day("2024-01-01"), day("2024-01-30")]);
  });
});

describe("fillDays", () => {
  it("fills the gaps between and around days with empty ones", () => {
    const filled = fillDays([day("2024-01-02", { review: 3 })], "2024-01-01", "2024-01-03");

    expect(filled.map(({ date, review }) => [date, review])).toEqual([
      ["2024-01-01", 0],
      ["2024-01-02", 3],
      ["2024-01-03", 0],
    ]);
  });

  it("drops days outside the range", () => {
    expect(fillDays([day("2023-12-31"), day("2024-01-01")], "2024-01-01", "2024-01-01")).toHaveLength(1);
  });
});

describe("rollUpDays", () => {
  it("sums days into Monday weeks", () => {
    // 2024-01-07 is a Sunday, 2024-01-08 a Monday.
    const weeks = rollUpDays(
      [
        day("2024-01-07", { review: 2, time: 10 }),
        day("2024-01-08", { review: 3, relearningHard: 2 }),
        day("2024-01-09", { new: 1, relearningHard: 1 }),
      ],
      "week",
    );

    expect(
      weeks.map(({ date, review, new: fresh, relearningHard, time }) => [date, review, fresh, relearningHard, time]),
    ).toEqual([
      ["2024-01-01", 2, 0, 0, 10],
      ["2024-01-08", 4, 1, 3, 0],
    ]);
  });

  it("sums days into calendar months", () => {
    const months = rollUpDays([day("2024-01-31"), day("2024-02-01"), day("2024-02-29")], "month");

    expect(months.map(({ date, review }) => [date, review])).toEqual([
      ["2024-01-01", 1],
      ["2024-02-01", 2],
    ]);
  });

  it("keeps days as they are", () => {
    expect(rollUpDays([day("2024-01-01")], "day")).toEqual([day("2024-01-01")]);
  });
});

describe("getAddedBuckets", () => {
  const added = [
    { date: "2023-12-20", count: 9 },
    { date: "2024-01-02", count: 2 },
    { date: "2024-01-31", count: 3 },
  ];

  it("covers the period's days ending today", () => {
    const buckets = getAddedBuckets(added, [], "month", "2024-01-31");

    expect(buckets).toHaveLength(30);
    expect(buckets[0]).toEqual({ date: "2024-01-02", count: 2 });
    expect(buckets.at(-1)).toEqual({ date: "2024-01-31", count: 3 });
  });

  it("starts all time at the first card added when it came before the first review", () => {
    const buckets = getAddedBuckets(added, [day("2024-01-05")], "all", "2024-01-31");

    expect(buckets.map(({ date, count }) => [date, count])).toEqual([
      ["2023-12-01", 9],
      ["2024-01-01", 5],
    ]);
  });
});

describe("getForecastBuckets", () => {
  it("covers a month of days from today, its last day included and the next left out", () => {
    const forecast = [
      { date: "2024-01-02", count: 3 },
      { date: "2024-01-31", count: 2 },
      { date: "2024-02-01", count: 7 },
    ];

    const buckets = getForecastBuckets(forecast, "2024-01-02", "month");

    expect(buckets).toHaveLength(30);
    expect(buckets[0]).toEqual({ date: "2024-01-02", count: 3 });
    expect(buckets[29]).toEqual({ date: "2024-01-31", count: 2 });
  });

  it("sums a year into Monday weeks, its last day included", () => {
    // 2024-01-03 is a Wednesday; the year's last day, 2025-01-01, is a Wednesday too.
    const forecast = [
      { date: "2024-01-03", count: 1 },
      { date: "2024-01-07", count: 2 },
      { date: "2024-01-08", count: 4 },
      { date: "2025-01-01", count: 5 },
    ];

    const buckets = getForecastBuckets(forecast, "2024-01-03", "year");

    expect(buckets[0]).toEqual({ date: "2024-01-01", count: 3 });
    expect(buckets[1]).toEqual({ date: "2024-01-08", count: 4 });
    expect(buckets.at(-1)).toEqual({ date: "2024-12-30", count: 5 });
  });
});

describe("getRetention", () => {
  it("counts review-state reviews not graded Again as recalled", () => {
    expect(getRetention([day("2024-01-01", { review: 8, reviewAgain: 1 }), day("2024-01-02", { review: 2 })])).toEqual({
      reviewed: 10,
      recalled: 9,
      rate: 0.9,
    });
  });

  it("has no rate without review-state reviews", () => {
    expect(getRetention([day("2024-01-01", { review: 0, new: 4 })]).rate).toBeNull();
  });
});

describe("getGrades", () => {
  it("sums each grade", () => {
    const days = [day("2024-01-01", { again: 1, good: 2 }), day("2024-01-02", { hard: 3, easy: 4, good: 1 })];

    expect(getGrades(days)).toEqual({ again: 1, hard: 3, good: 3, easy: 4 });
  });
});

describe("getGradesByState", () => {
  it("sums each grade under the state the card was in before it", () => {
    const grades = getGradesByState([
      day("2024-01-01", { newGood: 2, reviewAgain: 1, reviewEasy: 3 }),
      day("2024-01-02", { newGood: 1, learningHard: 4, relearningAgain: 5 }),
    ]);

    expect(grades).toEqual({
      new: { again: 0, hard: 0, good: 3, easy: 0 },
      learning: { again: 0, hard: 4, good: 0, easy: 0 },
      relearning: { again: 5, hard: 0, good: 0, easy: 0 },
      review: { again: 1, hard: 0, good: 0, easy: 3 },
    });
  });
});

describe("getHourlyBreakdown", () => {
  it("sums the period's hours by hour of the day, with no retention where no review card was reviewed", () => {
    const hours = [
      { date: "2024-02-29", hour: 9, reviews: 50, review: 50, reviewAgain: 0 },
      { date: "2024-03-01", hour: 9, reviews: 3, review: 2, reviewAgain: 1 },
      { date: "2024-03-02", hour: 9, reviews: 2, review: 2, reviewAgain: 0 },
      { date: "2024-03-02", hour: 21, reviews: 4, review: 0, reviewAgain: 0 },
    ];

    const breakdown = getHourlyBreakdown(hours, "2024-03-01", "2024-03-02");

    expect(breakdown).toHaveLength(24);
    expect(breakdown[9]).toEqual({ hour: 9, reviews: 5, review: 4, reviewAgain: 1, rate: 0.75 });
    expect(breakdown[21]).toEqual({ hour: 21, reviews: 4, review: 0, reviewAgain: 0, rate: null });
    expect(breakdown[0]).toEqual({ hour: 0, reviews: 0, review: 0, reviewAgain: 0, rate: null });
  });
});

describe("getTimeSpent", () => {
  it("sums time and averages it per review", () => {
    const days = [day("2024-01-01", { review: 2, time: 6000 }), day("2024-01-02", { new: 1, review: 1, time: 2000 })];

    expect(getTimeSpent(days)).toEqual({ total: 8000, average: 2000 });
  });

  it("has no average without reviews", () => {
    expect(getTimeSpent([]).average).toBeNull();
  });
});

describe("getStreaks", () => {
  it("counts the current streak through today", () => {
    const days = [day("2024-01-01"), day("2024-01-02"), day("2024-01-03")];

    expect(getStreaks(days, "2024-01-03")).toEqual({ current: 3, longest: 3 });
  });

  it("keeps the current streak while today has no reviews yet", () => {
    expect(getStreaks([day("2024-01-01"), day("2024-01-02")], "2024-01-03").current).toBe(2);
  });

  it("ends the current streak after a missed day", () => {
    expect(getStreaks([day("2024-01-01")], "2024-01-03").current).toBe(0);
  });

  it("finds the longest streak across a gap", () => {
    const days = [day("2024-01-01"), day("2024-01-02"), day("2024-01-03"), day("2024-01-05"), day("2024-01-06")];

    expect(getStreaks(days, "2024-01-06")).toEqual({ current: 2, longest: 3 });
  });

  it("is zero without history", () => {
    expect(getStreaks([], "2024-01-01")).toEqual({ current: 0, longest: 0 });
  });
});

describe("getHeatmapDays", () => {
  it("covers the last year up to today with every day valued", () => {
    const heatmap = getHeatmapDays([day("2024-12-30", { new: 2, review: 3 })], "2024-12-31");

    expect(heatmap).toHaveLength(HEATMAP_DAYS);
    expect(heatmap.at(-1)).toEqual({ date: "2024-12-31", value: 0 });
    expect(heatmap.at(-2)).toEqual({ date: "2024-12-30", value: 5 });
    expect(heatmap[0]?.date).toBe("2024-01-02");
  });
});

describe("summarizeStatistics", () => {
  it("sums a period's reviews and keeps the all-time streaks and the coming due cards", () => {
    const days = [
      day("2024-01-01", { review: 5, good: 5 }),
      day("2024-03-30", { new: 2, review: 4, reviewAgain: 1, again: 1, good: 5, time: 60_000 }),
      day("2024-03-31", { review: 2, good: 2, time: 30_000 }),
    ];
    const statistics = {
      today: "2024-03-31",
      days,
      hours: [],
      added: [
        { date: "2024-03-01", count: 7 },
        { date: "2024-03-02", count: 2 },
        { date: "2024-03-31", count: 1 },
      ],
      cards: { new: 1, learning: 0, relearning: 0, review: 3, young: 2, mature: 1, suspended: 0 },
      forecast: [
        { date: "2024-03-31", count: 2 },
        { date: "2024-04-06", count: 3 },
        { date: "2024-04-07", count: 4 },
      ],
      desiredRetention: 90,
      overdue: 4,
      reviewCards: [],
      algorithms: [],
    };

    const summary = summarizeStatistics(statistics, "month");

    expect(summary).toMatchObject({
      from: "2024-03-02",
      reviews: { new: 2, review: 6, total: 8 },
      daysStudied: 2,
      streaks: { current: 2, longest: 2 },
      retention: { reviewed: 6, recalled: 5 },
      desiredRetention: 90,
      grades: { again: 1, good: 7 },
      time: { total: 90_000 },
      due: { overdue: 4, today: 2, next7Days: 5, next30Days: 9 },
      cardsAdded: 3,
    });
  });
});

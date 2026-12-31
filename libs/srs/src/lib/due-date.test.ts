import { describe, expect, it } from "vitest";
import { parseDueDays, spreadDueDates } from "./due-date";

describe("parseDueDays", () => {
  it.each([
    ["0", { from: 0, to: 0 }],
    [" 7 ", { from: 7, to: 7 }],
    ["3-10", { from: 3, to: 10 }],
    ["3 – 10", { from: 3, to: 10 }],
    ["5-5", { from: 5, to: 5 }],
    ["36500", { from: 36_500, to: 36_500 }],
    ["36501", null],
    ["1-36501", null],
    ["10-3", null],
    ["", null],
    ["-3", null],
    ["3-", null],
    ["1.5", null],
    ["7!", null],
  ])("reads %j", (text, expected) => {
    expect(parseDueDays(text)).toEqual(expected);
  });
});

describe("spreadDueDates", () => {
  const options = { ids: ["a", "b", "c"], dayStartsAt: "05:00", now: new Date(2024, 0, 2, 6, 30) };

  it("puts 0 days at the start of today's learning day", () => {
    const { cards } = spreadDueDates({ ...options, ids: ["a"], days: { from: 0, to: 0 } });
    expect(cards).toEqual([{ id: "a", dueAt: new Date(2024, 0, 2, 5) }]);
  });

  it("counts from the learning day still running before the day starts", () => {
    const now = new Date(2024, 0, 2, 4, 30);
    const { cards } = spreadDueDates({ ...options, now, ids: ["a"], days: { from: 1, to: 1 } });
    expect(cards).toEqual([{ id: "a", dueAt: new Date(2024, 0, 2, 5) }]);
  });

  it("draws a day for each card, both ends of the range included", () => {
    const draws = [0, 0.5, 0.999];
    const { cards } = spreadDueDates({ ...options, days: { from: 3, to: 5 }, random: () => draws.shift()! });
    expect(cards).toEqual([
      { id: "a", dueAt: new Date(2024, 0, 5, 5) },
      { id: "b", dueAt: new Date(2024, 0, 6, 5) },
      { id: "c", dueAt: new Date(2024, 0, 7, 5) },
    ]);
  });
});

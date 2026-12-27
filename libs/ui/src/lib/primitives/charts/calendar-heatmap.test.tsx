import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarHeatmap } from "./calendar-heatmap";

const CELL_SIZE = 10;

describe("CalendarHeatmap", () => {
  it("runs each column from Monday down to Sunday, whatever weekday the days start on", () => {
    // 16 January 2027 is a Saturday.
    const cells = [
      { date: "2027-01-16", column: 0, row: 5 },
      { date: "2027-01-17", column: 0, row: 6 },
      { date: "2027-01-18", column: 1, row: 0 },
      { date: "2027-01-19", column: 1, row: 1 },
      { date: "2027-01-20", column: 1, row: 2 },
      { date: "2027-01-21", column: 1, row: 3 },
      { date: "2027-01-22", column: 1, row: 4 },
      { date: "2027-01-23", column: 1, row: 5 },
      { date: "2027-01-24", column: 1, row: 6 },
      { date: "2027-01-25", column: 2, row: 0 },
    ];

    const { container } = render(
      <CalendarHeatmap
        ariaLabel="Reviews"
        days={cells.map(({ date }) => ({ date, value: 1 }))}
        formatDate={String}
        formatValue={String}
        cellSize={CELL_SIZE}
      />,
    );

    const position = (rect: Element, axis: "x" | "y") => Math.floor(Number(rect.getAttribute(axis)) / CELL_SIZE);
    const drawn = [...container.querySelectorAll("rect")].map((rect) => [position(rect, "x"), position(rect, "y")]);
    expect(drawn).toEqual(cells.map(({ column, row }) => [column, row]));
  });
});

import { cell, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { tooltip } from "@tanstack/charts/tooltip";
import { useMemo } from "react";

const HEAT_LEVELS = 4;
const HEAT_PAINTS = Array.from({ length: HEAT_LEVELS + 1 }, (_, level) => `var(--bg-chart-heat-${level})`);

export type CalendarHeatmapDay = {
  /** A calendar date, `YYYY-MM-DD`; it names a day, not an instant, so no time zone applies. */
  date: string;
  value: number;
};

export type CalendarHeatmapProps = {
  ariaLabel: string;
  /** Consecutive days, oldest first, empty days included with value 0. */
  days: readonly CalendarHeatmapDay[];
  formatDate: (date: string) => string;
  formatValue: (value: number) => string;
  cellSize?: number;
};

// WHY: dates parse as UTC midnight so a daylight-saving change cannot move a day to another row.
function getWeekdayOffset(days: readonly CalendarHeatmapDay[]) {
  if (!days[0]) return 0;
  return (new Date(Date.parse(days[0].date)).getUTCDay() + 6) % 7;
}

export function CalendarHeatmap({ ariaLabel, days, formatDate, formatValue, cellSize = 12 }: CalendarHeatmapProps) {
  const offset = getWeekdayOffset(days);
  const weeks = Math.ceil((days.length + offset) / 7);
  const definition = useMemo(() => {
    const max = Math.max(0, ...days.map(({ value }) => value));
    const cells = days.map((day, index) => ({
      ...day,
      week: Math.floor((index + offset) / 7),
      weekday: (index + offset) % 7,
      level: day.value === 0 ? 0 : Math.max(1, Math.ceil((day.value / max) * HEAT_LEVELS)),
    }));

    return defineChart({
      marks: [cell(cells, { x: "week", y: "weekday", color: "level", radius: 2, inset: 1 })],
      color: { domain: HEAT_PAINTS.map((_, level) => level), range: HEAT_PAINTS },
      guides: false,
      scales: {
        x: { scale: () => scaleBand<number>() },
        // WHY: a scale, not a function that returns one: the chart gives a function's scale the order of the data as its
        // domain, so the rows would start at the oldest day's weekday.
        y: { scale: scaleBand<number>().domain([0, 1, 2, 3, 4, 5, 6]) },
      },
      tooltip: {
        use: tooltip,
        content: (points) => ({
          rows: points.map(({ datum }) => ({ label: formatDate(datum.date), value: formatValue(datum.value) })),
        }),
      },
    });
  }, [days, offset, formatDate, formatValue]);

  return (
    <Chart
      className="chart"
      definition={definition}
      ariaLabel={ariaLabel}
      width={weeks * cellSize}
      height={7 * cellSize}
    />
  );
}

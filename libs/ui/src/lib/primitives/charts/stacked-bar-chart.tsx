import { barY, defineChart, stack } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { useMemo } from "react";
import { chartColorPaint } from "./chart-color";
import type { ChartSeries } from "./chart-color";

export type StackedBarChartRow<TKey extends string> = {
  x: string;
  series: TKey;
  value: number;
};

export type StackedBarChartProps<TKey extends string> = {
  ariaLabel: string;
  rows: readonly StackedBarChartRow<TKey>[];
  series: readonly ChartSeries<TKey>[];
  formatX: (x: string) => string;
  formatValue: (value: number) => string;
  height?: number;
};

export function StackedBarChart<TKey extends string>({
  ariaLabel,
  rows,
  series,
  formatX,
  formatValue,
  height = 240,
}: StackedBarChartProps<TKey>) {
  const definition = useMemo(() => {
    const keys = series.map(({ key }) => key);
    const labels = new Map(series.map(({ key, label }) => [key, label]));

    return defineChart({
      marks: [
        barY(rows, {
          x: "x",
          y: "value",
          z: (row) => row.series,
          layout: stack({ order: keys }),
          radius: { end: 2 },
        }),
      ],
      // WHY: an explicit domain keeps each series on its color when a period has no rows of it.
      color: { domain: keys, range: series.map(({ color }) => chartColorPaint(color)) },
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.2),
          axis: { ticks: { format: formatX }, tickLabels: { thin: { priority: "ends" } } },
        },
        y: { scale: scaleLinear, nice: true, grid: { strokeOpacity: 0.15 } },
      },
      focus: "group-x",
      tooltip: {
        use: tooltip,
        content: (points) => ({
          title: points[0] ? formatX(points[0].datum.x) : undefined,
          rows: points.map(({ datum, color }) => ({
            label: labels.get(datum.series) ?? datum.series,
            value: formatValue(datum.value),
            color,
          })),
        }),
      },
    });
  }, [rows, series, formatX, formatValue]);

  return <Chart className="chart" definition={definition} ariaLabel={ariaLabel} height={height} />;
}

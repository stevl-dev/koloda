import { barY, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { useMemo } from "react";
import { chartColorPaint } from "./chart-color";
import type { ChartColor } from "./chart-color";

export type BarChartRow = {
  x: string;
  value: number;
};

export type BarChartProps = {
  ariaLabel: string;
  rows: readonly BarChartRow[];
  color: ChartColor;
  formatX: (x: string) => string;
  formatValue: (value: number) => string;
  height?: number;
};

export function BarChart({ ariaLabel, rows, color, formatX, formatValue, height = 240 }: BarChartProps) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: [barY(rows, { x: "x", y: "value", fill: chartColorPaint(color), radius: { end: 2 } })],
        scales: {
          x: {
            scale: () => scaleBand<string>().padding(0.2),
            axis: { ticks: { format: formatX }, tickLabels: { thin: { priority: "ends" } } },
          },
          y: { scale: scaleLinear, nice: true, grid: { strokeOpacity: 0.15 } },
        },
        tooltip: {
          use: tooltip,
          content: (points) => ({
            rows: points.map(({ datum }) => ({ label: formatX(datum.x), value: formatValue(datum.value) })),
          }),
        },
      }),
    [rows, color, formatX, formatValue],
  );

  return <Chart className="chart" definition={definition} ariaLabel={ariaLabel} height={height} />;
}

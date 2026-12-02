export type ChartColor = "blue" | "red" | "green" | "orange" | "purple" | "cyan";

export type ChartSeries<TKey extends string> = {
  key: TKey;
  label: string;
  color: ChartColor;
};

export function chartColorPaint(color: ChartColor) {
  return `var(--fg-chart-${color})`;
}

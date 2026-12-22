import { BarChart, CalendarHeatmap, Layout, StackedBarChart } from "@koloda/ui";
import type { BarChartRow, CalendarHeatmapDay, ChartSeries, StackedBarChartRow } from "@koloda/ui";

type ReviewState = "new" | "learning" | "relearning" | "review";

const SERIES: ChartSeries<ReviewState>[] = [
  { key: "new", label: "New", color: "blue" },
  { key: "learning", label: "Learning", color: "orange" },
  { key: "relearning", label: "Relearning", color: "red" },
  { key: "review", label: "Review", color: "green" },
];

const DAY_MS = 86_400_000;
const LAST_DAY = Date.UTC(2026, 11, 2);

function sampleCount(index: number, scale: number) {
  return Math.round((Math.sin(index * 1.7) + 1.2) * scale * ((index * 7) % 5 === 0 ? 0 : 1));
}

function isoDate(index: number, length: number) {
  return new Date(LAST_DAY - (length - 1 - index) * DAY_MS).toISOString().slice(0, 10);
}

const STACKED_ROWS: StackedBarChartRow<ReviewState>[] = Array.from({ length: 30 }, (_, index) =>
  SERIES.map(({ key }, seriesIndex) => ({
    x: isoDate(index, 30),
    series: key,
    value: sampleCount(index + seriesIndex, 4 + seriesIndex * 3),
  })),
).flat();

const FORECAST_ROWS: BarChartRow[] = Array.from({ length: 30 }, (_, index) => ({
  x: isoDate(index, 30),
  value: sampleCount(index, 12),
}));

const HEATMAP_DAYS: CalendarHeatmapDay[] = Array.from({ length: 365 }, (_, index) => ({
  date: isoDate(index, 365),
  value: sampleCount(index, 20),
}));

const formatDay = (date: string) => date.slice(5);
const formatCount = (value: number) => String(value);

export function ChartsPage() {
  return (
    <Layout.Content isAlwaysVisible>
      <Layout.Container>
        <div className="flex flex-col gap-8 p-4">
          <section className="flex flex-col gap-2">
            <h2 className="text-level-1 font-semibold">Stacked bars</h2>
            <StackedBarChart
              ariaLabel="Reviews per day"
              rows={STACKED_ROWS}
              series={SERIES}
              formatX={formatDay}
              formatValue={formatCount}
            />
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-level-1 font-semibold">Calendar heatmap</h2>
            <div className="overflow-x-auto">
              <CalendarHeatmap
                ariaLabel="Reviews in the last year"
                days={HEATMAP_DAYS}
                formatDate={(date) => date}
                formatValue={formatCount}
              />
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-level-1 font-semibold">Bars</h2>
            <BarChart
              ariaLabel="Cards due per day"
              rows={FORECAST_ROWS}
              color="blue"
              formatX={formatDay}
              formatValue={formatCount}
            />
          </section>
        </div>
      </Layout.Container>
    </Layout.Content>
  );
}

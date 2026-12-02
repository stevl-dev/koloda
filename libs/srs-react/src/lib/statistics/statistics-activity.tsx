import { useNumberFormatter } from "@koloda/core-react";
import {
  fillDays,
  getHeatmapDays,
  getPeriodBucket,
  getPeriodStart,
  getStreaks,
  reviewCount,
  rollUpDays,
} from "@koloda/srs";
import type { Statistics, StatisticsPeriod } from "@koloda/srs";
import { CalendarHeatmap, StackedBarChart } from "@koloda/ui";
import type { ChartSeries, StackedBarChartRow } from "@koloda/ui";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMemo } from "react";
import { CARD_STATES } from "../cards/card-rules";
import { useStatisticsDateFormat } from "./statistics-format";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

type ReviewState = "new" | "learning" | "relearning" | "review";

type StatisticsActivityProps = { statistics: Statistics; period: StatisticsPeriod };

export function StatisticsActivity({ statistics, period }: StatisticsActivityProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const bucket = getPeriodBucket(period);
  const { formatBucket, formatDate } = useStatisticsDateFormat(bucket);
  const { days, today } = statistics;

  const series = useMemo<ChartSeries<ReviewState>[]>(
    () => [
      { key: "new", label: _(CARD_STATES[0].t), color: "blue" },
      { key: "learning", label: _(CARD_STATES[1].t), color: "orange" },
      { key: "relearning", label: _(CARD_STATES[3].t), color: "red" },
      { key: "review", label: _(CARD_STATES[2].t), color: "green" },
    ],
    [_],
  );
  const rows = useMemo(() => {
    const filled = fillDays(days, getPeriodStart(days, period, today), today);
    return rollUpDays(filled, bucket).flatMap((day) =>
      series.map(({ key }): StackedBarChartRow<ReviewState> => ({ x: day.date, series: key, value: day[key] })),
    );
  }, [days, period, today, bucket, series]);
  const heatmap = useMemo(() => getHeatmapDays(days, today), [days, today]);
  const streaks = getStreaks(days, today);
  const formatCount = (value: number) => formatNumber(value);
  const dayUnit = (count: number) => _(msg`${plural(count, { other: "statistics.activity.days" })}`);

  return (
    <StatisticsSection title={_(msg`statistics.activity.title`)}>
      {days.every((day) => reviewCount(day) === 0) ? (
        <p className="fg-level-3">{_(msg`statistics.activity.empty`)}</p>
      ) : (
        <>
          <div className="flex flex-row flex-wrap gap-8">
            <StatisticsFigure
              label={_(msg`statistics.activity.current-streak`)}
              value={formatNumber(streaks.current)}
              unit={dayUnit(streaks.current)}
            />
            <StatisticsFigure
              label={_(msg`statistics.activity.longest-streak`)}
              value={formatNumber(streaks.longest)}
              unit={dayUnit(streaks.longest)}
            />
          </div>
          <StackedBarChart
            ariaLabel={_(msg`statistics.activity.reviews`)}
            rows={rows}
            series={series}
            formatX={formatBucket}
            formatValue={formatCount}
          />
          <div className="overflow-x-auto">
            <CalendarHeatmap
              ariaLabel={_(msg`statistics.activity.calendar`)}
              days={heatmap}
              formatDate={formatDate}
              formatValue={formatCount}
            />
          </div>
        </>
      )}
    </StatisticsSection>
  );
}

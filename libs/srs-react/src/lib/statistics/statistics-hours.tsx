import { useNumberFormatter } from "@koloda/core-react";
import { getHourlyBreakdown, getPeriodStart } from "@koloda/srs";
import type { Statistics, StatisticsPeriod } from "@koloda/srs";
import { BarChart } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useCallback, useMemo } from "react";
import { useStatisticsHourFormat } from "./statistics-format";
import { StatisticsSection } from "./statistics-section";

type StatisticsHoursProps = { statistics: Statistics; period: StatisticsPeriod };

export function StatisticsHours({ statistics, period }: StatisticsHoursProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const formatHour = useStatisticsHourFormat();
  const { days, hours, today } = statistics;
  const breakdown = useMemo(
    () => getHourlyBreakdown(hours, getPeriodStart(days, period, today), today),
    [days, hours, period, today],
  );
  const reviewRows = useMemo(
    () => breakdown.map(({ hour, reviews }) => ({ x: String(hour), value: reviews })),
    [breakdown],
  );
  // WHY: an hour without reviews of cards in review state has no retention, which a zero bar would misstate.
  const retentionRows = useMemo(
    () => breakdown.flatMap(({ hour, rate }) => (rate === null ? [] : [{ x: String(hour), value: rate * 100 }])),
    [breakdown],
  );
  const formatX = useCallback((x: string) => formatHour(Number(x)), [formatHour]);
  const percent = useCallback((value: number) => `${formatNumber(value, 1)}%`, [formatNumber]);
  const hasReviews = reviewRows.some(({ value }) => value > 0);

  return (
    <StatisticsSection title={_(msg`statistics.hours.title`)}>
      {hasReviews ? (
        <>
          <h3 className="text-level-3 text-sm">{_(msg`statistics.hours.reviews`)}</h3>
          <BarChart
            ariaLabel={_(msg`statistics.hours.reviews`)}
            rows={reviewRows}
            color="cyan"
            formatX={formatX}
            formatValue={formatNumber}
          />
          {retentionRows.length > 0 && (
            <>
              <h3 className="text-level-3 text-sm">{_(msg`statistics.hours.retention`)}</h3>
              <BarChart
                ariaLabel={_(msg`statistics.hours.retention`)}
                rows={retentionRows}
                color="green"
                formatX={formatX}
                formatValue={percent}
              />
            </>
          )}
        </>
      ) : (
        <p className="text-level-3">{_(msg`statistics.hours.empty`)}</p>
      )}
    </StatisticsSection>
  );
}

import { useNumberFormatter } from "@koloda/core-react";
import { fillDays, getPeriodBucket, getPeriodStart, getTimeSpent, rollUpDays } from "@koloda/srs";
import type { Statistics, StatisticsPeriod } from "@koloda/srs";
import { BarChart } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useCallback, useMemo } from "react";
import { useStatisticsDateFormat } from "./statistics-format";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

const MINUTE_MS = 60_000;

type StatisticsTimeProps = { statistics: Statistics; period: StatisticsPeriod };

export function StatisticsTime({ statistics, period }: StatisticsTimeProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const bucket = getPeriodBucket(period);
  const { formatBucket } = useStatisticsDateFormat(bucket);
  const { days, today } = statistics;
  const periodDays = useMemo(() => fillDays(days, getPeriodStart(days, period, today), today), [days, period, today]);
  const rows = useMemo(
    () => rollUpDays(periodDays, bucket).map(({ date, time }) => ({ x: date, value: time / MINUTE_MS })),
    [periodDays, bucket],
  );
  const { total, average } = getTimeSpent(periodDays);
  const minutes = useCallback(
    (value: number) => {
      const count = formatNumber(value);
      return _(msg`statistics.time.minutes ${count}`);
    },
    [_, formatNumber],
  );
  const seconds = (value: number) => {
    const count = formatNumber(value / 1000, 1);
    return _(msg`statistics.time.seconds ${count}`);
  };

  return (
    <StatisticsSection title={_(msg`statistics.time.title`)}>
      <div className="flex flex-row flex-wrap gap-8">
        <StatisticsFigure label={_(msg`statistics.time.total`)} value={minutes(total / MINUTE_MS)} />
        <StatisticsFigure label={_(msg`statistics.time.average`)} value={average === null ? "—" : seconds(average)} />
      </div>
      {total > 0 && (
        <BarChart
          ariaLabel={_(msg`statistics.time.chart`)}
          rows={rows}
          color="purple"
          formatX={formatBucket}
          formatValue={minutes}
        />
      )}
    </StatisticsSection>
  );
}

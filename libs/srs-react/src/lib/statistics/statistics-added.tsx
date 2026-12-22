import { useNumberFormatter } from "@koloda/core-react";
import { getAddedBuckets, getPeriodBucket } from "@koloda/srs";
import type { Statistics, StatisticsPeriod } from "@koloda/srs";
import { BarChart } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMemo } from "react";
import { useStatisticsDateFormat } from "./statistics-format";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

type StatisticsAddedProps = { statistics: Statistics; period: StatisticsPeriod };

export function StatisticsAdded({ statistics, period }: StatisticsAddedProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const { formatBucket } = useStatisticsDateFormat(getPeriodBucket(period));
  const { added, days, today } = statistics;
  const rows = useMemo(
    () => getAddedBuckets(added, days, period, today).map(({ date, count }) => ({ x: date, value: count })),
    [added, days, period, today],
  );
  const total = rows.reduce((sum, { value }) => sum + value, 0);

  return (
    <StatisticsSection title={_(msg`statistics.added.title`)}>
      {total === 0 ? (
        <p className="text-level-3">{_(msg`statistics.added.empty`)}</p>
      ) : (
        <>
          <StatisticsFigure label={_(msg`statistics.added.total`)} value={formatNumber(total)} />
          <BarChart
            ariaLabel={_(msg`statistics.added.chart`)}
            rows={rows}
            color="orange"
            formatX={formatBucket}
            formatValue={formatNumber}
          />
        </>
      )}
    </StatisticsSection>
  );
}

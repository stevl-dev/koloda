import { useNumberFormatter } from "@koloda/core-react";
import { addDays, FORECAST_DAYS } from "@koloda/srs";
import type { Statistics } from "@koloda/srs";
import { BarChart } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMemo } from "react";
import { useStatisticsDateFormat } from "./statistics-format";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

type StatisticsForecastProps = { statistics: Statistics };

export function StatisticsForecast({ statistics }: StatisticsForecastProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const { formatBucket } = useStatisticsDateFormat("day");
  const { forecast, today } = statistics;
  const rows = useMemo(() => {
    const counts = new Map(forecast.map(({ date, count }) => [date, count]));
    return Array.from({ length: FORECAST_DAYS }, (_, index) => {
      const date = addDays(today, index);
      return { x: date, value: counts.get(date) ?? 0 };
    });
  }, [forecast, today]);
  const dueToday = rows[0]?.value ?? 0;
  const dueTotal = rows.reduce((sum, { value }) => sum + value, 0);
  const formatCount = (value: number) => formatNumber(value);

  return (
    <StatisticsSection title={_(msg`statistics.forecast.title`)}>
      {dueTotal === 0 ? (
        <p className="fg-level-3">{_(msg`statistics.forecast.empty`)}</p>
      ) : (
        <>
          <div className="flex flex-row flex-wrap gap-8">
            <StatisticsFigure label={_(msg`statistics.forecast.today`)} value={formatNumber(dueToday)} />
            <StatisticsFigure label={_(msg`statistics.forecast.total`)} value={formatNumber(dueTotal)} />
          </div>
          <BarChart
            ariaLabel={_(msg`statistics.forecast.chart`)}
            rows={rows}
            color="blue"
            formatX={formatBucket}
            formatValue={formatCount}
          />
        </>
      )}
    </StatisticsSection>
  );
}

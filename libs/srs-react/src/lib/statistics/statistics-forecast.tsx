import { useNumberFormatter } from "@koloda/core-react";
import { FORECAST_SPANS, getForecastBuckets, getPeriodBucket } from "@koloda/srs";
import type { Statistics, StatisticsForecastSpan } from "@koloda/srs";
import { BarChart, ToggleGroup } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMemo, useState } from "react";
import { useStatisticsDateFormat } from "./statistics-format";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

// WHY: the spans share the periods' labels, since each covers as many learning days as the period of its name.
const SPAN_LABELS = {
  month: msg`statistics.period.month`,
  quarter: msg`statistics.period.quarter`,
  year: msg`statistics.period.year`,
} as const satisfies Record<StatisticsForecastSpan, unknown>;

type StatisticsForecastProps = { statistics: Statistics };

export function StatisticsForecast({ statistics }: StatisticsForecastProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const [span, setSpan] = useState<StatisticsForecastSpan>("month");
  const { formatBucket } = useStatisticsDateFormat(getPeriodBucket(span));
  const { forecast, today, overdue } = statistics;
  const rows = useMemo(
    () => getForecastBuckets(forecast, today, span).map(({ date, count }) => ({ x: date, value: count })),
    [forecast, today, span],
  );
  const dueToday = forecast.find(({ date }) => date === today)?.count ?? 0;
  const dueTotal = rows.reduce((sum, { value }) => sum + value, 0);

  return (
    <StatisticsSection title={_(msg`statistics.forecast.title`)}>
      <ToggleGroup
        aria-label={_(msg`statistics.forecast.span`)}
        selectedKeys={[span]}
        disallowEmptySelection
        onSelectionChange={(keys) => {
          const [key] = keys;
          if (FORECAST_SPANS.includes(key as StatisticsForecastSpan)) setSpan(key as StatisticsForecastSpan);
        }}
      >
        {FORECAST_SPANS.map((id) => (
          <ToggleGroup.Item id={id} key={id}>
            {_(SPAN_LABELS[id])}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
      {dueTotal === 0 ? (
        <p className="text-level-3">{_(msg`statistics.forecast.empty`)}</p>
      ) : (
        <>
          <div className="flex flex-row flex-wrap gap-8">
            <StatisticsFigure label={_(msg`statistics.forecast.today`)} value={formatNumber(dueToday)} />
            <StatisticsFigure label={_(msg`statistics.forecast.overdue`)} value={formatNumber(overdue)} />
            <StatisticsFigure label={_(msg`statistics.forecast.total`)} value={formatNumber(dueTotal)} />
          </div>
          <BarChart
            ariaLabel={_(msg`statistics.forecast.chart`)}
            rows={rows}
            color="blue"
            formatX={formatBucket}
            formatValue={formatNumber}
          />
        </>
      )}
    </StatisticsSection>
  );
}

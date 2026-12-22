import { useNumberFormatter } from "@koloda/core-react";
import { getCardDistributions } from "@koloda/srs";
import type { Statistics, StatisticsDistribution } from "@koloda/srs";
import { BarChart } from "@koloda/ui";
import type { ChartColor } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useCallback, useMemo } from "react";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

type StatisticsDistributionsProps = { statistics: Statistics };

export function StatisticsDistributions({ statistics }: StatisticsDistributionsProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  // WHY: retrievability falls as time passes, so it is computed for the moment the figures arrive.
  const distributions = useMemo(() => getCardDistributions(statistics, new Date()), [statistics]);
  const days = useCallback(
    (value: number) => {
      const count = formatNumber(value, 1);
      return _(msg`statistics.distributions.days ${count}`);
    },
    [_, formatNumber],
  );
  const percent = useCallback((value: number) => `${formatNumber(value)}%`, [formatNumber]);

  return (
    <StatisticsSection title={_(msg`statistics.distributions.title`)}>
      {statistics.reviewCards.length === 0 ? (
        <p className="text-level-3">{_(msg`statistics.distributions.empty`)}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <StatisticsHistogram
            title={_(msg`statistics.distributions.interval`)}
            averageLabel={_(msg`statistics.distributions.interval-average`)}
            distribution={distributions.interval}
            color="blue"
            formatAverage={days}
          />
          <StatisticsHistogram
            title={_(msg`statistics.distributions.stability`)}
            averageLabel={_(msg`statistics.distributions.stability-average`)}
            distribution={distributions.stability}
            color="green"
            formatAverage={days}
          />
          <StatisticsHistogram
            title={_(msg`statistics.distributions.difficulty`)}
            averageLabel={_(msg`statistics.distributions.difficulty-average`)}
            distribution={distributions.difficulty}
            color="orange"
            formatAverage={percent}
          />
          <StatisticsHistogram
            title={_(msg`statistics.distributions.retrievability`)}
            averageLabel={_(msg`statistics.distributions.retrievability-average`)}
            distribution={distributions.retrievability}
            color="purple"
            formatAverage={percent}
          />
        </div>
      )}
    </StatisticsSection>
  );
}

type StatisticsHistogramProps = {
  title: string;
  averageLabel: string;
  distribution: StatisticsDistribution;
  color: ChartColor;
  formatAverage: (value: number) => string;
};

function StatisticsHistogram({ title, averageLabel, distribution, color, formatAverage }: StatisticsHistogramProps) {
  const formatNumber = useNumberFormatter();
  const { bins, average } = distribution;
  const rows = useMemo(() => bins.map(({ from, count }) => ({ x: String(from), value: count })), [bins]);
  const labels = useMemo(
    () =>
      new Map(
        bins.map(({ from, to }) => [
          String(from),
          to === null ? `${formatNumber(from)}+` : `${formatNumber(from)}–${formatNumber(to)}`,
        ]),
      ),
    [bins, formatNumber],
  );
  const formatX = useCallback((x: string) => labels.get(x) ?? x, [labels]);

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <StatisticsFigure label={averageLabel} value={average === null ? "—" : formatAverage(average)} />
      <BarChart ariaLabel={title} rows={rows} color={color} formatX={formatX} formatValue={formatNumber} />
    </div>
  );
}

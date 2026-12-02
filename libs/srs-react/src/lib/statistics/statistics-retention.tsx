import { useNumberFormatter } from "@koloda/core-react";
import { FSRS_GRADES, getGrades, getPeriodStart, getRetention } from "@koloda/srs";
import type { Statistics, StatisticsPeriod } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

// INVARIANT: in the order of `FSRS_GRADES`, which labels the grades the user gives.
const GRADES = ["again", "hard", "good", "easy"] as const;

type StatisticsRetentionProps = { statistics: Statistics; period: StatisticsPeriod };

export function StatisticsRetention({ statistics, period }: StatisticsRetentionProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const { days, today, desiredRetention } = statistics;
  const start = getPeriodStart(days, period, today);
  const inPeriod = days.filter(({ date }) => date >= start);
  const retention = getRetention(inPeriod);
  const grades = getGrades(inPeriod);
  const gradeTotal = grades.again + grades.hard + grades.good + grades.easy;
  const percent = (value: number) => `${formatNumber(value * 100, 1)}%`;

  return (
    <StatisticsSection title={_(msg`statistics.retention.title`)}>
      <div className="flex flex-row flex-wrap gap-8">
        <StatisticsFigure
          label={_(msg`statistics.retention.true`)}
          value={retention.rate === null ? "—" : percent(retention.rate)}
        />
        {desiredRetention !== null && (
          <StatisticsFigure label={_(msg`statistics.retention.desired`)} value={`${formatNumber(desiredRetention)}%`} />
        )}
        <StatisticsFigure label={_(msg`statistics.retention.reviewed`)} value={formatNumber(retention.reviewed)} />
      </div>
      <div className="flex flex-row flex-wrap gap-8">
        {GRADES.map((grade, index) => (
          <StatisticsFigure
            key={grade}
            label={_(FSRS_GRADES[index])}
            value={formatNumber(grades[grade])}
            unit={gradeTotal === 0 ? undefined : percent(grades[grade] / gradeTotal)}
          />
        ))}
      </div>
    </StatisticsSection>
  );
}

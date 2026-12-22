import { useNumberFormatter } from "@koloda/core-react";
import { FSRS_GRADES, getGrades, getGradesByState, getPeriodStart, getRetention } from "@koloda/srs";
import type { Statistics, StatisticsPeriod } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { CARD_STATES } from "../cards/card-rules";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

// INVARIANT: in the order of `FSRS_GRADES`, which labels the grades the user gives.
const GRADES = ["again", "hard", "good", "easy"] as const;

// WHY: in the order the activity bars stack the states; `CARD_STATES` lists review before relearning.
const STATE_ROWS = [
  { key: "new", label: CARD_STATES[0].t },
  { key: "learning", label: CARD_STATES[1].t },
  { key: "relearning", label: CARD_STATES[3].t },
  { key: "review", label: CARD_STATES[2].t },
] as const;

type StatisticsRetentionProps = { statistics: Statistics; period: StatisticsPeriod };

export function StatisticsRetention({ statistics, period }: StatisticsRetentionProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const { days, today, desiredRetention } = statistics;
  const start = getPeriodStart(days, period, today);
  const inPeriod = days.filter(({ date }) => date >= start);
  const retention = getRetention(inPeriod);
  const grades = getGrades(inPeriod);
  const gradesByState = getGradesByState(inPeriod);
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
      <table className="text-sm">
        <caption className="text-left text-level-3 pb-1">{_(msg`statistics.retention.by-state`)}</caption>
        <thead>
          <tr className="text-level-3">
            <th />
            {GRADES.map((grade, index) => (
              <th key={grade} className="text-right font-medium px-2">
                {_(FSRS_GRADES[index])}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {STATE_ROWS.map(({ key, label }) => {
            const row = gradesByState[key];
            const rowTotal = row.again + row.hard + row.good + row.easy;
            return (
              <tr key={key}>
                <th className="text-left font-normal">{_(label)}</th>
                {GRADES.map((grade) => (
                  <td key={grade} className="text-right px-2 tabular-nums">
                    {formatNumber(row[grade])}
                    {rowTotal > 0 && <span className="text-level-3"> {percent(row[grade] / rowTotal)}</span>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </StatisticsSection>
  );
}

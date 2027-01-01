import { useNumberFormatter } from "@koloda/core-react";
import type { Statistics } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { CARD_STATES } from "../cards/card-rules";
import { StatisticsFigure, StatisticsSection } from "./statistics-section";

type StatisticsCollectionProps = { statistics: Statistics };

export function StatisticsCollection({ statistics }: StatisticsCollectionProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const { cards } = statistics;

  return (
    <StatisticsSection title={_(msg`statistics.collection.title`)}>
      <div className="flex flex-row flex-wrap gap-8">
        <StatisticsFigure label={_(CARD_STATES[0].t)} value={formatNumber(cards.new)} />
        <StatisticsFigure label={_(CARD_STATES[1].t)} value={formatNumber(cards.learning)} />
        <StatisticsFigure label={_(CARD_STATES[3].t)} value={formatNumber(cards.relearning)} />
        <StatisticsFigure label={_(CARD_STATES[2].t)} value={formatNumber(cards.review)} />
        <StatisticsFigure label={_(msg`statistics.collection.young`)} value={formatNumber(cards.young)} />
        <StatisticsFigure label={_(msg`statistics.collection.mature`)} value={formatNumber(cards.mature)} />
        <StatisticsFigure label={_(msg`statistics.collection.suspended`)} value={formatNumber(cards.suspended)} />
      </div>
    </StatisticsSection>
  );
}

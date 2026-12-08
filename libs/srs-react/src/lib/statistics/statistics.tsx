import { queriesAtom } from "@koloda/core-react";
import { STATISTICS_PERIODS } from "@koloda/srs";
import type { StatisticsPeriod } from "@koloda/srs";
import { Layout, QueryState, Select, ToggleGroup, useRouteFocus } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { StatisticsActivity } from "./statistics-activity";
import { StatisticsAdded } from "./statistics-added";
import { StatisticsCollection } from "./statistics-collection";
import { StatisticsDistributions } from "./statistics-distributions";
import { StatisticsForecast } from "./statistics-forecast";
import { StatisticsHours } from "./statistics-hours";
import { StatisticsRetention } from "./statistics-retention";
import { StatisticsTime } from "./statistics-time";

const ALL_DECKS = "all";

const PERIOD_LABELS = {
  month: msg`statistics.period.month`,
  quarter: msg`statistics.period.quarter`,
  year: msg`statistics.period.year`,
  all: msg`statistics.period.all`,
} as const satisfies Record<StatisticsPeriod, unknown>;

export function Statistics() {
  const { _ } = useLingui();
  const ref = useRouteFocus();
  const { getDecksQuery, getStatisticsQuery } = useAtomValue(queriesAtom);
  const [deckId, setDeckId] = useState<string>(ALL_DECKS);
  const [period, setPeriod] = useState<StatisticsPeriod>("month");
  const { data: decks = [] } = useQuery(getDecksQuery());
  const query = useQuery({
    ...getStatisticsQuery({ deckId: deckId === ALL_DECKS ? undefined : deckId }),
    // WHY: keeps the charts on screen while another deck's figures load, instead of flashing the loader.
    placeholderData: keepPreviousData,
  });
  const deckItems = [{ id: ALL_DECKS, title: _(msg`statistics.deck.all`) }, ...decks];

  return (
    <>
      <Layout.Header>
        <Layout.H1>{_(msg`statistics.title`)}</Layout.H1>
      </Layout.Header>
      <Layout.Container ref={ref} tabIndex={-1}>
        <div className="flex flex-col gap-8 w-full max-w-main mx-auto p-4">
          <div className="flex flex-row flex-wrap items-center gap-2">
            <Select
              aria-label={_(msg`statistics.deck.label`)}
              popoverVariants={{ class: "min-w-48 w-[var(--trigger-width)]" }}
              items={deckItems}
              value={deckId}
              onChange={(key) => {
                if (key !== null) setDeckId(String(key));
              }}
            >
              {({ id, title }) => (
                <Select.ListBoxItem id={id} textValue={title} key={id}>
                  {title}
                </Select.ListBoxItem>
              )}
            </Select>
            <ToggleGroup
              aria-label={_(msg`statistics.period.label`)}
              selectedKeys={[period]}
              disallowEmptySelection
              onSelectionChange={(keys) => {
                const [key] = keys;
                if (STATISTICS_PERIODS.includes(key as StatisticsPeriod)) setPeriod(key as StatisticsPeriod);
              }}
            >
              {STATISTICS_PERIODS.map((id) => (
                <ToggleGroup.Item id={id} key={id}>
                  {_(PERIOD_LABELS[id])}
                </ToggleGroup.Item>
              ))}
            </ToggleGroup>
          </div>
          <QueryState query={query}>
            {(statistics) => (
              <div className="flex flex-col gap-10">
                <StatisticsActivity statistics={statistics} period={period} />
                <StatisticsRetention statistics={statistics} period={period} />
                <StatisticsHours statistics={statistics} period={period} />
                <StatisticsForecast statistics={statistics} />
                <StatisticsCollection statistics={statistics} />
                <StatisticsDistributions statistics={statistics} />
                <StatisticsTime statistics={statistics} period={period} />
                <StatisticsAdded statistics={statistics} period={period} />
              </div>
            )}
          </QueryState>
        </div>
      </Layout.Container>
    </>
  );
}

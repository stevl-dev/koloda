import { queriesAtom } from "@koloda/core-react";
import { buildDeckTree, deckTreeRows, STATISTICS_PERIODS } from "@koloda/srs";
import type { StatisticsPeriod } from "@koloda/srs";
import { Layout, QueryState, Select, ToggleGroup, useRouteFocus } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { StatisticsActivity } from "./statistics-activity";
import { StatisticsAdded } from "./statistics-added";
import { StatisticsCollection } from "./statistics-collection";
import { StatisticsDistributions } from "./statistics-distributions";
import { StatisticsForecast } from "./statistics-forecast";
import { StatisticsHours } from "./statistics-hours";
import { StatisticsRetention } from "./statistics-retention";
import { StatisticsTime } from "./statistics-time";

const ALL_DECKS = "all";

type Scope = "deck" | "subtree";
const SCOPES: Scope[] = ["subtree", "deck"];

const SCOPE_LABELS = {
  deck: msg`statistics.scope.deck`,
  subtree: msg`statistics.scope.subtree`,
} as const satisfies Record<Scope, unknown>;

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
  // WHY: a parent's figures cover its subdecks by default, as its lesson counts do (LESSONS.md §Lessons Overview).
  const [scope, setScope] = useState<Scope>("subtree");
  const { data: decks = [] } = useQuery(getDecksQuery());
  const rows = useMemo(() => deckTreeRows(buildDeckTree(decks), new Set()), [decks]);
  const hasSubdecks = rows.some((row) => row.deck.id === deckId && row.hasChildren);
  const query = useQuery({
    ...getStatisticsQuery(
      deckId === ALL_DECKS ? {} : hasSubdecks ? { deckId, withSubdecks: scope === "subtree" } : { deckId },
    ),
    // WHY: keeps the charts on screen while another deck's figures load, instead of flashing the loader.
    placeholderData: keepPreviousData,
  });
  const deckItems = [
    { id: ALL_DECKS, title: _(msg`statistics.deck.all`), depth: 0 },
    ...rows.map(({ deck, depth }) => ({ id: deck.id, title: deck.title, depth })),
  ];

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
              {({ id, title, depth }) => (
                <Select.ListBoxItem id={id} textValue={title} key={id}>
                  <span className="flex flex-row min-w-0">
                    {/* WHY: indents the list only; the chosen deck shows flush in the select's button. */}
                    <span aria-hidden="true" className="shrink-0 [button_&]:hidden" style={{ width: `${depth}rem` }} />
                    <span className="truncate">{title}</span>
                  </span>
                </Select.ListBoxItem>
              )}
            </Select>
            {hasSubdecks && (
              <ToggleGroup
                aria-label={_(msg`statistics.scope.label`)}
                selectedKeys={[scope]}
                disallowEmptySelection
                onSelectionChange={(keys) => {
                  const [key] = keys;
                  if (SCOPES.includes(key as Scope)) setScope(key as Scope);
                }}
              >
                {SCOPES.map((id) => (
                  <ToggleGroup.Item id={id} key={id}>
                    {_(SCOPE_LABELS[id])}
                  </ToggleGroup.Item>
                ))}
              </ToggleGroup>
            )}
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

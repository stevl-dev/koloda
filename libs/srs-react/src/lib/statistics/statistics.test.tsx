import { langAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { GetStatisticsData, Statistics as StatisticsData, StatisticsDay } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { createDeck, createQueryClient, testId } from "../../test/test-helpers";
import { Statistics } from "./statistics";

// The charts draw SVG from measured sizes jsdom lacks; the page's part is what it hands them.
vi.mock("@koloda/ui", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  StackedBarChart: ({ ariaLabel, rows }: { ariaLabel: string; rows: { x: string }[] }) => (
    <div role="img" aria-label={ariaLabel} data-buckets={new Set(rows.map(({ x }) => x)).size} />
  ),
  CalendarHeatmap: ({ ariaLabel, days }: { ariaLabel: string; days: unknown[] }) => (
    <div role="img" aria-label={ariaLabel} data-days={days.length} />
  ),
}));

i18n.loadAndActivate({ locale: "en", messages: {} });

// WORKAROUND: jsdom lacks getAnimations; react-aria's SharedElementTransition under the toggle group
// calls it when the selection moves.
if (!Element.prototype.getAnimations) {
  Element.prototype.getAnimations = () => [];
}

const TODAY = "2024-03-31";

function reviewDay(date: string, review: number): StatisticsDay {
  const counts = { new: 0, learning: 0, relearning: 0, again: 0, hard: 0, good: review, easy: 0, reviewAgain: 0 };
  return { date, ...counts, review, time: 0 };
}

function statistics(overrides: Partial<StatisticsData> = {}): StatisticsData {
  return {
    today: TODAY,
    days: [],
    cards: { new: 0, learning: 0, relearning: 0, review: 0, young: 0, mature: 0 },
    forecast: [],
    desiredRetention: null,
    ...overrides,
  };
}

function renderStatistics(getStatistics: (data: GetStatisticsData) => StatisticsData) {
  const store = createStore();
  store.set(langAtom, "en");
  const read = vi.fn(async (data: GetStatisticsData) => getStatistics(data));
  store.set(queriesAtom, {
    getSettingsQuery: () => ({ queryKey: queryKeys.settings.detail("hotkeys"), queryFn: async () => null }),
    getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => [createDeck({ title: "Spanish" })] }),
    getStatisticsQuery: (data: GetStatisticsData) => ({
      queryKey: queryKeys.statistics.detail(data),
      queryFn: () => read(data),
    }),
  } as unknown as Queries);
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <Statistics />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  return read;
}

describe("Statistics", () => {
  it("says there are no reviews instead of drawing charts", async () => {
    renderStatistics(() => statistics());

    expect(await screen.findByText("statistics.activity.empty")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("draws a month of days, the last year as a calendar, and the streaks", async () => {
    const days = ["2024-03-28", "2024-03-29", "2024-03-30"].map((date) => reviewDay(date, 2));
    renderStatistics(() => statistics({ days }));

    const bars = await screen.findByRole("img", { name: "statistics.activity.reviews" });
    expect(bars.dataset.buckets).toBe("30");
    expect(screen.getByRole("img", { name: "statistics.activity.calendar" }).dataset.days).toBe("365");
    expect(screen.getByText("statistics.activity.current-streak").nextSibling?.firstChild?.textContent).toBe("3");
    expect(screen.getByText("statistics.activity.longest-streak").nextSibling?.firstChild?.textContent).toBe("3");
  });

  it("sums a year of days into weeks", async () => {
    renderStatistics(() => statistics({ days: [reviewDay(TODAY, 1)] }));
    await screen.findByRole("img", { name: "statistics.activity.reviews" });

    fireEvent.click(screen.getByRole("radio", { name: "statistics.period.year" }));

    // 365 days ending on Sunday 2024-03-31 start on Saturday 2023-04-01, so they touch 53 Monday weeks.
    expect(screen.getByRole("img", { name: "statistics.activity.reviews" }).dataset.buckets).toBe("53");
  });

  it("reads one deck's statistics when the deck is chosen", async () => {
    const read = renderStatistics(() => statistics());
    await screen.findByText("statistics.activity.empty");

    fireEvent.click(screen.getByRole("button", { name: /statistics.deck.label/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Spanish" }));
    await screen.findByText("statistics.activity.empty");

    expect(read).toHaveBeenLastCalledWith({ deckId: testId(1) });
  });
});

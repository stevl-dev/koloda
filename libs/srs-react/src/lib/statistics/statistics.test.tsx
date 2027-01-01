import { langAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { DEFAULT_FSRS_ALGORITHM, emptyStatisticsDay } from "@koloda/srs";
import type { GetStatisticsData, Statistics as StatisticsData, StatisticsDay } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
  BarChart: ({ ariaLabel, rows }: { ariaLabel: string; rows: { value: number }[] }) => (
    <div role="img" aria-label={ariaLabel} data-total={rows.reduce((sum, { value }) => sum + value, 0)} />
  ),
}));

i18n.loadAndActivate({ locale: "en", messages: {} });

// WORKAROUND: jsdom lacks getAnimations; react-aria's SharedElementTransition under the toggle group
// calls it when the selection moves.
if (!Element.prototype.getAnimations) {
  Element.prototype.getAnimations = () => [];
}

const TODAY = "2024-03-31";

function reviewDay(date: string, review: number, fields: Partial<StatisticsDay> = {}): StatisticsDay {
  return { ...emptyStatisticsDay(date), review, good: review, reviewGood: review, ...fields };
}

function figure(label: string) {
  // WHY: a figure's label is a span; the grades table repeats grade and state names in its headers.
  return screen.getByText(label, { exact: true, selector: "span" }).nextSibling?.firstChild?.textContent;
}

function statistics(overrides: Partial<StatisticsData> = {}): StatisticsData {
  return {
    today: TODAY,
    days: [],
    hours: [],
    added: [],
    cards: { new: 0, learning: 0, relearning: 0, review: 0, young: 0, mature: 0, suspended: 0 },
    forecast: [],
    desiredRetention: null,
    overdue: 0,
    reviewCards: [],
    algorithms: [],
    ...overrides,
  };
}

const SPANISH = createDeck({ title: "Spanish" });

function renderStatistics(getStatistics: (data: GetStatisticsData) => StatisticsData, decks = [SPANISH]) {
  const store = createStore();
  store.set(langAtom, "en");
  const read = vi.fn(async (data: GetStatisticsData) => getStatistics(data));
  store.set(queriesAtom, {
    getSettingsQuery: () => ({ queryKey: queryKeys.settings.detail("hotkeys"), queryFn: async () => null }),
    getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => decks }),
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
    expect(screen.getByText("statistics.distributions.empty")).toBeTruthy();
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

    const periods = screen.getByRole("radiogroup", { name: "statistics.period.label" });
    fireEvent.click(within(periods).getByRole("radio", { name: "statistics.period.year" }));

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
    expect(screen.queryByRole("radiogroup", { name: "statistics.scope.label" })).toBeNull();
  });

  describe("a deck with subdecks", () => {
    const LANGUAGES = createDeck({ id: testId(11), title: "Languages" });
    const ROMANCE = createDeck({ id: testId(12), title: "Romance", parentId: LANGUAGES.id });
    const MUSIC = createDeck({ id: testId(13), title: "Music" });

    async function chooseLanguages() {
      const read = renderStatistics(() => statistics(), [LANGUAGES, MUSIC, ROMANCE]);
      await screen.findByText("statistics.activity.empty");
      fireEvent.click(screen.getByRole("button", { name: /statistics.deck.label/ }));
      const options = within(await screen.findByRole("listbox")).getAllByRole("option");
      expect(options.map((option) => option.textContent)).toEqual([
        "statistics.deck.all",
        "Languages",
        "Romance",
        "Music",
      ]);
      fireEvent.click(options[1]!);
      await screen.findByText("statistics.activity.empty");
      return read;
    }

    it("reads the deck with its subdecks by default", async () => {
      const read = await chooseLanguages();

      expect(read).toHaveBeenLastCalledWith({ deckId: LANGUAGES.id, withSubdecks: true });
      const scopes = screen.getByRole("radiogroup", { name: "statistics.scope.label" });
      expect(within(scopes).getByRole("radio", { name: "statistics.scope.subtree" }).getAttribute("aria-checked")).toBe(
        "true",
      );
    });

    it("reads the deck alone when the user chooses this deck only", async () => {
      const read = await chooseLanguages();

      const scopes = screen.getByRole("radiogroup", { name: "statistics.scope.label" });
      fireEvent.click(within(scopes).getByRole("radio", { name: "statistics.scope.deck" }));

      await vi.waitFor(() => expect(read).toHaveBeenLastCalledWith({ deckId: LANGUAGES.id, withSubdecks: false }));
    });
  });

  it("shows true retention, the grades, and the deck's desired retention", async () => {
    const days = [reviewDay(TODAY, 8, { again: 1, good: 7, reviewAgain: 1 })];
    renderStatistics(() => statistics({ days, desiredRetention: 90 }));

    await screen.findByText("statistics.retention.true");
    expect(figure("statistics.retention.true")).toBe("87.5%");
    expect(figure("statistics.retention.desired")).toBe("90%");
    expect(figure("statistics.retention.reviewed")).toBe("8");
    expect(figure("fsrs.grades.again")).toBe("1");
    expect(figure("fsrs.grades.good")).toBe("7");
  });

  it("splits the grades by the card's state before the grade", async () => {
    const days = [reviewDay(TODAY, 4, { reviewAgain: 1, reviewGood: 3, newGood: 2, newEasy: 2 })];
    renderStatistics(() => statistics({ days }));

    const table = await screen.findByRole("table", { name: "statistics.retention.by-state" });
    const rows = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => Array.from(row.children, ({ textContent }) => textContent));
    expect(rows).toEqual([
      ["card.state.untouched", "0 0.0%", "0 0.0%", "2 50.0%", "2 50.0%"],
      ["card.state.learn", "0", "0", "0", "0"],
      ["card.state.relearn", "0", "0", "0", "0"],
      ["card.state.review", "1 25.0%", "0 0.0%", "3 75.0%", "0 0.0%"],
    ]);
  });

  it("shows a dash for retention and leaves out the desired retention for all decks without review cards", async () => {
    renderStatistics(() => statistics({ days: [reviewDay(TODAY, 0, { new: 2 })] }));

    await screen.findByText("statistics.retention.true");
    expect(figure("statistics.retention.true")).toBe("—");
    expect(screen.queryByText("statistics.retention.desired")).toBeNull();
  });

  it("forecasts the cards due over the next month, and over a year when chosen", async () => {
    const forecast = [
      { date: TODAY, count: 4 },
      { date: "2024-04-02", count: 3 },
      { date: "2024-10-17", count: 6 },
    ];
    renderStatistics(() => statistics({ forecast, overdue: 2 }));

    expect((await screen.findByRole("img", { name: "statistics.forecast.chart" })).dataset.total).toBe("7");
    expect(figure("statistics.forecast.today")).toBe("4");
    expect(figure("statistics.forecast.overdue")).toBe("2");
    expect(figure("statistics.forecast.total")).toBe("7");

    const spans = screen.getByRole("radiogroup", { name: "statistics.forecast.span" });
    fireEvent.click(within(spans).getByRole("radio", { name: "statistics.period.year" }));

    expect(screen.getByRole("img", { name: "statistics.forecast.chart" }).dataset.total).toBe("13");
    expect(figure("statistics.forecast.total")).toBe("13");
  });

  it("says no cards come due instead of drawing an empty forecast", async () => {
    renderStatistics(() => statistics());

    expect(await screen.findByText("statistics.forecast.empty")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "statistics.forecast.chart" })).toBeNull();
  });

  it("counts the collection by state", async () => {
    const cards = { new: 5, learning: 2, relearning: 1, review: 9, young: 4, mature: 5, suspended: 3 };
    renderStatistics(() => statistics({ cards }));

    await screen.findByText("statistics.collection.young");
    expect(figure("card.state.untouched")).toBe("5");
    expect(figure("card.state.review")).toBe("9");
    expect(figure("statistics.collection.young")).toBe("4");
    expect(figure("statistics.collection.mature")).toBe("5");
    expect(figure("statistics.collection.suspended")).toBe("3");
  });

  it("draws the distributions of the cards in review with their averages", async () => {
    const reviewCard = {
      stability: 10,
      stabilityFast: 3,
      difficulty: 5.5,
      lastReviewedAt: new Date(),
      algorithmId: "a",
    };
    const reviewCards = [
      { ...reviewCard, scheduledDays: 10 },
      { ...reviewCard, scheduledDays: 20 },
    ];
    renderStatistics(() =>
      statistics({ reviewCards, algorithms: [{ id: "a", weights: DEFAULT_FSRS_ALGORITHM.weights }] }),
    );

    const interval = await screen.findByRole("img", { name: "statistics.distributions.interval" });
    expect(interval.dataset.total).toBe("2");
    expect(figure("statistics.distributions.interval-average")).toBe("statistics.distributions.days 15.0");
    expect(figure("statistics.distributions.difficulty-average")).toBe("50%");
  });

  it("draws the period's reviews by hour, and retention only for hours with review cards", async () => {
    const hours = [
      { date: "2024-01-05", hour: 8, reviews: 40, review: 40, reviewAgain: 0 },
      { date: TODAY, hour: 8, reviews: 3, review: 2, reviewAgain: 1 },
      { date: TODAY, hour: 20, reviews: 5, review: 0, reviewAgain: 0 },
    ];
    renderStatistics(() => statistics({ days: [reviewDay(TODAY, 8)], hours }));

    expect((await screen.findByRole("img", { name: "statistics.hours.reviews" })).dataset.total).toBe("8");
    expect(screen.getByRole("img", { name: "statistics.hours.retention" }).dataset.total).toBe("50");
  });

  it("says there are no reviews by hour instead of drawing charts", async () => {
    renderStatistics(() => statistics());

    expect(await screen.findByText("statistics.hours.empty")).toBeTruthy();
    expect(screen.getByText("statistics.added.empty")).toBeTruthy();
  });

  it("counts the cards added in the period", async () => {
    const added = [
      { date: "2024-01-05", count: 40 },
      { date: "2024-03-20", count: 3 },
      { date: TODAY, count: 2 },
    ];
    renderStatistics(() => statistics({ added }));

    expect((await screen.findByRole("img", { name: "statistics.added.chart" })).dataset.total).toBe("5");
    expect(figure("statistics.added.total")).toBe("5");
  });

  it("sums the time spent and averages it per review", async () => {
    const days = [reviewDay(TODAY, 4, { time: 120_000 })];
    renderStatistics(() => statistics({ days }));

    expect((await screen.findByRole("img", { name: "statistics.time.chart" })).dataset.total).toBe("2");
    expect(figure("statistics.time.total")).toBe("statistics.time.minutes 2");
    expect(figure("statistics.time.average")).toBe("statistics.time.seconds 30.0");
  });
});

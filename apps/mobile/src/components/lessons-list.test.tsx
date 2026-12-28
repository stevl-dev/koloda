import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import { LessonsList } from "./lessons-list";

const lessons = {
  total: { untouched: 5, learn: 1, review: 7, total: 13 },
  decks: [
    { id: "01900000-0000-7000-8000-000000000101", title: "Spanish", untouched: 3, learn: 1, review: 7, total: 11 },
    { id: "01900000-0000-7000-8000-000000000102", title: "Chemistry", untouched: 2, learn: 0, review: 0, total: 2 },
    { id: "01900000-0000-7000-8000-000000000103", title: "History", untouched: 0, learn: 0, review: 0, total: 0 },
  ],
};

const totals = {
  reviewTotals: { untouched: 4, learn: 0, review: 30, total: 34 },
  dailyLimits: {
    total: null,
    untouched: { value: 20, counts: true },
    learn: { value: null, counts: false },
    review: { value: 200, counts: true },
  },
};

async function renderList(result: unknown) {
  activateLanguage("en");
  let lessonsResult = result;
  let totalsResult: unknown = totals;
  const getLessons = jest.fn((_params: string) => Promise.resolve(JSON.stringify(lessonsResult)));
  const getTodaysReviewTotals = () => Promise.resolve(JSON.stringify(totalsResult));
  const queries = createMobileQueries(fakeFacade({ getLessons, getTodaysReviewTotals }));
  const onStart = jest.fn();

  await render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}
      >
        <MobileQueriesContext.Provider value={queries}>
          <LessonsList onStart={onStart} />
        </MobileQueriesContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  // WHY: a later read returns what changed since, as cards coming due and a new learning day would.
  const change = (nextLessons: unknown, nextTotals: unknown) => {
    lessonsResult = nextLessons;
    totalsResult = nextTotals;
  };
  return { getLessons, onStart, change };
}

// History's card comes due, and today's totals start over with a new learning day.
const historyDue = {
  ...lessons,
  decks: lessons.decks.map((deck) => (deck.title === "History" ? { ...deck, untouched: 1, total: 1 } : deck)),
};
const newDayTotals = { ...totals, reviewTotals: { untouched: 0, learn: 0, review: 0, total: 0 } };

describe("LessonsList", () => {
  it("starts a lesson of the pressed type, for one deck or across all decks from the first row", async () => {
    const { getLessons, onStart } = await renderList(lessons);

    expect(await screen.findByText("All decks")).toBeTruthy();
    // WHY: no `dueAt` crosses; Rust reads the lessons due as of now.
    expect(JSON.parse(getLessons.mock.calls[0][0])).not.toHaveProperty("dueAt");
    const [allDecksReview, spanishReview] = screen.getAllByRole("button", { name: "Review, 7 cards" });
    await fireEvent.press(spanishReview);
    expect(onStart).toHaveBeenLastCalledWith("review", lessons.decks[0].id);
    await fireEvent.press(allDecksReview);
    expect(onStart).toHaveBeenLastCalledWith("review", null);
    await fireEvent.press(screen.getByRole("button", { name: "Total, 2 cards" }));
    expect(onStart).toHaveBeenLastCalledWith("total", lessons.decks[1].id);
  });

  it("does not start a lesson of a type with nothing due", async () => {
    const { onStart } = await renderList(lessons);

    await fireEvent.press(await screen.findByRole("button", { name: "Learn, 0 cards" }));
    expect(onStart).not.toHaveBeenCalled();
  });

  it("shows what was learned today against each daily limit, with no limit as ∞", async () => {
    await renderList(lessons);

    expect(await screen.findByText("Learned today")).toBeTruthy();
    expect(screen.getByText("4 / 20")).toBeTruthy();
    expect(screen.getByText("20%")).toBeTruthy();
    expect(screen.getByText("0 / ∞")).toBeTruthy();
    expect(screen.getByText("30 / 200")).toBeTruthy();
    expect(screen.getByText("15%")).toBeTruthy();
    expect(screen.getByText("34 / ∞")).toBeTruthy();
  });

  it("says a deck with no due cards has nothing due, instead of zero counts", async () => {
    await renderList(lessons);

    expect(await screen.findByText("History")).toBeTruthy();
    expect(screen.getByText("Nothing due")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Total, 0 cards" })).toBeNull();
  });

  it("points a library with no decks at the sync settings", async () => {
    await renderList({ total: { untouched: 0, learn: 0, review: 0, total: 0 }, decks: [] });

    expect(await screen.findByText(/^No decks yet\./)).toBeTruthy();
    expect(screen.getByText("Open sync settings")).toBeTruthy();
  });

  it("shows cards that come due and a new day's progress within a minute, with no pull", async () => {
    jest.useFakeTimers();
    try {
      const { change } = await renderList(lessons);
      expect(await screen.findByText("Nothing due")).toBeTruthy();
      expect(screen.getByText("4 / 20")).toBeTruthy();

      change(historyDue, newDayTotals);
      await act(() => jest.advanceTimersByTimeAsync(60_000));

      expect(screen.queryByText("Nothing due")).toBeNull();
      expect(screen.getByText("0 / 20")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("refreshes the counts and today's progress when the user returns to the app", async () => {
    const listeners: Array<(state: AppStateStatus) => void> = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => {} };
    });
    const { change } = await renderList(lessons);
    expect(await screen.findByText("Nothing due")).toBeTruthy();

    change(historyDue, newDayTotals);
    await act(async () => listeners.forEach((listener) => listener("active")));

    expect(await screen.findByText("0 / 20")).toBeTruthy();
    expect(screen.queryByText("Nothing due")).toBeNull();
    jest.restoreAllMocks();
  });
});

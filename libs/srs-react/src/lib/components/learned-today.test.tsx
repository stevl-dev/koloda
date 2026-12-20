import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../test/test-helpers";
import { LearnedToday } from "./learned-today";

i18n.loadAndActivate({ locale: "en", messages: {} });

const TOTALS = {
  reviewTotals: { untouched: 0, learn: 0, review: 0, total: 0 },
  dailyLimits: {
    total: null,
    untouched: { value: 20, counts: true },
    learn: { value: null, counts: false },
    review: { value: 200, counts: true },
  },
};

describe("LearnedToday", () => {
  afterEach(() => vi.useRealTimers());

  it("refetches today's totals every minute while mounted, so they start over with the learning day", async () => {
    vi.useFakeTimers();
    const getTotals = vi.fn(async () => TOTALS);
    const store = createStore();
    store.set(queriesAtom, {
      getTodayReviewTotalsQuery: () => ({ queryKey: queryKeys.lessons.todayReviewTotals(), queryFn: getTotals }),
    } as unknown as Queries);

    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={createQueryClient()}>
          <JotaiProvider store={store}>
            <LearnedToday />
          </JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(getTotals).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(59_999));
    expect(getTotals).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(getTotals).toHaveBeenCalledTimes(2);
  });
});

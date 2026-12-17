import { AppError } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  createCard,
  createLessonData,
  createLessonsResult,
  createQueryClient,
  createTodaysReviewTotals,
  testId,
} from "../../test/test-helpers";
import { chooseLessonTagAtom, closeLessonStateAtom, openLessonAtom, submitLessonSetupAtom } from "./lesson-actions";
import {
  lessonContentAtom,
  lessonLoadErrorAtom,
  lessonPhaseAtom,
  lessonSetupAtom,
  lessonSetupIsCurrentAtom,
} from "./lesson-selectors";
import { useLessonSessionCore } from "./use-lesson-session-core";

const TOTAL_LESSONS = createLessonsResult({
  total: {
    untouched: 5,
    learn: 4,
    review: 8,
    total: 17,
  },
});

const TOTAL_TODAY_REVIEW_TOTALS = createTodaysReviewTotals({
  dailyLimits: {
    total: 6,
    untouched: { value: 3, counts: true },
    learn: { value: 2, counts: true },
    review: { value: 4, counts: false },
  },
  reviewTotals: {
    untouched: 1,
    learn: 1,
    review: 3,
  },
});

const REQUEST = { type: "total" as const, deckId: testId(7) };

function buildQueries(overrides: Partial<Queries> = {}): Queries {
  const queries: Partial<Queries> = {
    getSettingsQuery: (name) => ({
      queryKey: queryKeys.settings.detail(name),
      queryFn: async () => null,
    }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: async () => TOTAL_TODAY_REVIEW_TOTALS,
    }),
    getLessonsQuery: (filters) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: async () => TOTAL_LESSONS,
    }),
    getLessonDataQuery: (params) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: async () => createLessonData(),
    }),
    submitLessonResultMutation: () => ({
      mutationFn: async () => undefined,
    }),
    ...overrides,
  };
  return queries as Queries;
}

function createWrapper(options?: { queries?: Queries }) {
  const store = createStore();
  const queryClient = createQueryClient();
  const queries = options?.queries ?? buildQueries();

  return {
    store,
    queryClient,
    queries,
    Wrapper: function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    },
  };
}

describe("useLessonSessionCore", () => {
  it("initializes once when settings, totals, and lessons are ready", async () => {
    const { store, queries, Wrapper } = createWrapper();
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    expect(store.get(lessonSetupAtom)?.filters).toEqual({ deckIds: [testId(7)] });
    expect(store.get(lessonSetupAtom)?.learnAheadLimit).toBeUndefined();
    expect(store.get(lessonSetupAtom)?.available).toEqual(TOTAL_LESSONS.total);
  });

  it("does not initialize until the lessons query resolves", async () => {
    let resolveLessons!: (value: typeof TOTAL_LESSONS) => void;
    const { store, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonsQuery: (filters) => ({
          queryKey: queryKeys.lessons.all(filters),
          queryFn: () =>
            new Promise((resolve) => {
              resolveLessons = resolve;
            }),
        }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("preparing");
    });
    expect(store.get(lessonSetupAtom)).toBeNull();

    await act(async () => {
      resolveLessons(TOTAL_LESSONS);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
  });

  it.each([
    {
      query: "lessons",
      overrides: (queryFn: () => Promise<never>): Partial<Queries> => ({
        getLessonsQuery: (filters) => ({ queryKey: queryKeys.lessons.all(filters), queryFn }),
      }),
    },
    {
      query: "learning settings",
      overrides: (queryFn: () => Promise<never>): Partial<Queries> => ({
        getSettingsQuery: (name) => ({ queryKey: queryKeys.settings.detail(name), queryFn }),
      }),
    },
    {
      query: "today review totals",
      overrides: (queryFn: () => Promise<never>): Partial<Queries> => ({
        getTodayReviewTotalsQuery: () => ({ queryKey: queryKeys.lessons.todayReviewTotals(), queryFn }),
      }),
    },
  ])("finishes with a stored error when the $query prepare query rejects", async ({ query, overrides }) => {
    const prepareError = new AppError("db.get", `${query} unavailable`);
    const { store, queries, Wrapper } = createWrapper({
      queries: buildQueries(
        overrides(async () => {
          throw prepareError;
        }),
      ),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("finished");
    });
    expect(store.get(lessonLoadErrorAtom)).toBe(prepareError);
    expect(store.get(lessonSetupAtom)).toBeNull();
  });

  it("finishes when card data loads as null", async () => {
    const { store, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonDataQuery: (params) => ({
          queryKey: queryKeys.lessons.data(params),
          queryFn: async () => null,
        }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    act(() => {
      store.set(submitLessonSetupAtom);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("finished");
    });
  });

  it("finishes with a stored error when getLessonData rejects", async () => {
    const loadError = new AppError("db.get", "lesson cards unavailable");
    const { store, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonDataQuery: (params) => ({
          queryKey: queryKeys.lessons.data(params),
          queryFn: async () => {
            throw loadError;
          },
        }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    act(() => {
      store.set(submitLessonSetupAtom);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("finished");
    });
    expect(store.get(lessonLoadErrorAtom)).toBe(loadError);
    expect(store.get(lessonContentAtom)).toBeUndefined();
  });

  it("initializes a reopened lesson from refetched counts, not stale cached ones", async () => {
    const updatedLessons = createLessonsResult({ total: { untouched: 9, total: 9 } });
    let lessons = TOTAL_LESSONS;
    const pendingRefetches: Array<() => void> = [];
    const { store, queryClient, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonsQuery: (filters) => ({
          queryKey: queryKeys.lessons.all(filters),
          queryFn: () => {
            const result = lessons;
            if (result === TOTAL_LESSONS) return Promise.resolve(result);
            return new Promise((resolve) => {
              pendingRefetches.push(() => resolve(result));
            });
          },
        }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
    act(() => {
      store.set(closeLessonStateAtom);
    });
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });

    // A card change while the dialog is closed marks every lesson count stale.
    lessons = updatedLessons;
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.lessons.all() }));
    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(pendingRefetches).toHaveLength(1);
    });
    act(() => {
      pendingRefetches[0]?.();
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
    expect(store.get(lessonSetupAtom)?.available).toEqual(updatedLessons.total);
  });

  it("waits out a refetch of counts whose last fetch failed instead of finishing on that old error", async () => {
    const refetchError = new AppError("db.get", "lessons unavailable");
    let calls = 0;
    let resolveRefetch!: (value: typeof TOTAL_LESSONS) => void;
    const { store, queryClient, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonsQuery: (filters) => ({
          queryKey: queryKeys.lessons.all(filters),
          queryFn: () => {
            calls += 1;
            if (calls === 1) return Promise.resolve(TOTAL_LESSONS);
            if (calls === 2) return Promise.reject(refetchError);
            return new Promise((resolve) => {
              resolveRefetch = resolve;
            });
          },
        }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
    // WHY: a query that failed after a success keeps its data and its error, and keeps reporting that error while
    // the next fetch runs; one with no data goes back to pending instead.
    await act(() => queryClient.refetchQueries({ queryKey: queryKeys.lessons.all() }));
    act(() => {
      store.set(closeLessonStateAtom);
    });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(calls).toBe(3);
    });
    expect(store.get(lessonPhaseAtom)).toBe("preparing");
    act(() => {
      resolveRefetch(TOTAL_LESSONS);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
    expect(store.get(lessonLoadErrorAtom)).toBeNull();
  });

  it("loads card data once after setup is submitted", async () => {
    const getLessonData = vi.fn().mockResolvedValue(createLessonData());
    const { store, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonDataQuery: (params) => ({ queryKey: queryKeys.lessons.data(params), queryFn: getLessonData }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    act(() => {
      store.set(submitLessonSetupAtom);
    });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("studying");
    });
    expect(store.get(lessonContentAtom)?.index).toBe(0);
    expect(getLessonData).toHaveBeenCalledOnce();
  });

  it("counts again for a chosen tag, and starts only on its counts", async () => {
    const TAGGED_LESSONS = createLessonsResult({ total: { untouched: 1, learn: 0, review: 2, total: 3 } });
    let resolveTagged: (result: typeof TAGGED_LESSONS) => void = () => {};
    const getLessonData = vi.fn().mockResolvedValue(createLessonData());
    const { store, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonsQuery: (filters) => ({
          queryKey: queryKeys.lessons.all(filters),
          queryFn: () =>
            filters?.tag
              ? new Promise<typeof TAGGED_LESSONS>((resolve) => (resolveTagged = resolve))
              : Promise.resolve({ ...TOTAL_LESSONS, tags: ["japanese", "japanese::grammar"] }),
        }),
        getLessonDataQuery: (params) => ({ queryKey: queryKeys.lessons.data(params), queryFn: getLessonData }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });
    act(() => {
      store.set(openLessonAtom, REQUEST);
    });
    await waitFor(() => expect(store.get(lessonPhaseAtom)).toBe("configuring"));
    expect(store.get(lessonSetupAtom)?.tags).toEqual(["japanese", "japanese::grammar"]);

    act(() => {
      store.set(chooseLessonTagAtom, "japanese");
    });
    act(() => {
      store.set(submitLessonSetupAtom);
    });

    expect(store.get(lessonPhaseAtom)).toBe("configuring");
    expect(store.get(lessonSetupIsCurrentAtom)).toBe(false);
    await act(async () => resolveTagged(TAGGED_LESSONS));
    await waitFor(() => expect(store.get(lessonSetupIsCurrentAtom)).toBe(true));
    expect(store.get(lessonSetupAtom)?.available).toEqual(TAGGED_LESSONS.total);
    expect(store.get(lessonSetupAtom)?.filters).toEqual({ deckIds: [testId(7)], tag: "japanese" });

    act(() => {
      store.set(submitLessonSetupAtom);
    });
    await waitFor(() => expect(store.get(lessonPhaseAtom)).toBe("studying"));
    expect(getLessonData).toHaveBeenCalledOnce();
    expect(getLessonData.mock.calls[0][0].queryKey).toEqual(
      queryKeys.lessons.data({
        amounts: store.get(lessonSetupAtom)!.amounts,
        filters: { deckIds: [testId(7)], tag: "japanese" },
      }),
    );
  });

  it("loads fresh card data when a lesson reopens with the same amounts", async () => {
    const getLessonData = vi
      .fn()
      .mockResolvedValueOnce(createLessonData({ cards: [createCard({ id: testId(1) })] }))
      .mockResolvedValueOnce(createLessonData({ cards: [createCard({ id: testId(2) })] }));
    const { store, queryClient, queries, Wrapper } = createWrapper({
      queries: buildQueries({
        getLessonDataQuery: (params) => ({ queryKey: queryKeys.lessons.data(params), queryFn: getLessonData }),
      }),
    });
    renderHook(() => useLessonSessionCore(queries), { wrapper: Wrapper });

    async function startStudying() {
      act(() => {
        store.set(openLessonAtom, REQUEST);
      });
      await waitFor(() => {
        expect(store.get(lessonPhaseAtom)).toBe("configuring");
      });
      act(() => {
        store.set(submitLessonSetupAtom);
      });
      await waitFor(() => {
        expect(store.get(lessonPhaseAtom)).toBe("studying");
      });
    }

    await startStudying();
    expect(store.get(lessonContentAtom)?.card.id).toBe(testId(1));

    act(() => {
      store.set(closeLessonStateAtom);
    });
    // WHY: a user cannot reopen in the same task as the close. Let the closed session's entry go first,
    // as it does in the app between the two clicks.
    await waitFor(() => {
      const entries = queryClient.getQueryCache().findAll({ queryKey: queryKeys.lessons.dataAll() });
      expect(entries.some(({ state }) => state.data !== undefined)).toBe(false);
    });
    await startStudying();

    expect(store.get(lessonContentAtom)?.card.id).toBe(testId(2));
    expect(getLessonData).toHaveBeenCalledTimes(2);
  });
});

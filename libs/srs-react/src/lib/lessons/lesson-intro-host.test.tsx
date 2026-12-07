import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  createLessonData,
  createLessonsResult,
  createQueryClient,
  createTodaysReviewTotals,
  testId,
} from "../../test/test-helpers";
import { openLessonAtom, selectLessonGradeAtom, submitLessonCardAtom, submitLessonSetupAtom } from "./lesson-actions";
import { continueLessonIntroAtom, lessonIntroHostAtom, openLessonIntroAtom } from "./lesson-intro-host";
import {
  lessonContentAtom,
  lessonPhaseAtom,
  lessonRequestAtom,
  lessonSessionCardsAtom,
  lessonSetupAtom,
  lessonUploadLogAtom,
} from "./lesson-selectors";
import { useLessonSession } from "./use-lesson-session";

const HOST_LESSONS = createLessonsResult({ total: { untouched: 5, learn: 0, review: 0, total: 5 } });

const INTRO_TEXTS = [
  { front: "First question", back: "First answer" },
  { front: "Second question", back: "Second answer" },
];

const GRADE = { again: 0, good: 2, easy: 3 } as const;

function buildHostQueries() {
  const submit = vi.fn(async () => undefined);
  const getLessonData = vi.fn(async () => createLessonData());
  const queries: Partial<Queries> = {
    getSettingsQuery: (name) => ({
      queryKey: queryKeys.settings.detail(name),
      queryFn: async () => null,
    }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: async () => createTodaysReviewTotals(),
    }),
    getLessonsQuery: (filters) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: async () => HOST_LESSONS,
    }),
    getLessonDataQuery: (params) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: getLessonData,
    }),
    submitLessonResultMutation: () => ({ mutationFn: submit }),
  };
  return { queries: queries as Queries, submit, getLessonData };
}

function createWrapper() {
  const store = createStore();
  const queryClient = createQueryClient();
  const host = buildHostQueries();
  store.set(queriesAtom, host.queries);

  return {
    store,
    host,
    Wrapper: function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    },
  };
}

async function startIntro(store: ReturnType<typeof createStore>) {
  act(() => {
    store.set(openLessonIntroAtom, INTRO_TEXTS);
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

function grade(store: ReturnType<typeof createStore>, gradeIndex: number) {
  act(() => {
    store.set(submitLessonCardAtom);
    store.set(selectLessonGradeAtom, gradeIndex);
  });
}

function gradeDelay(store: ReturnType<typeof createStore>, gradeIndex: number) {
  const due = store.get(lessonContentAtom)?.grades[gradeIndex]?.card.dueAt;
  return due ? due.getTime() - Date.now() : Number.NaN;
}

async function continueToSecondPass(store: ReturnType<typeof createStore>) {
  await waitFor(() => {
    expect(store.get(lessonUploadLogAtom)).not.toEqual({});
  });
  act(() => {
    store.set(continueLessonIntroAtom);
  });
  await waitFor(() => {
    expect(store.get(lessonPhaseAtom)).not.toBe("preparing");
  });
}

function shownFront(store: ReturnType<typeof createStore>) {
  return Object.values(store.get(lessonContentAtom)?.card.content ?? {})[0]?.text;
}

describe("intro lesson", () => {
  it("studies every intro card from memory and saves no grade to the host", async () => {
    const { store, host, Wrapper } = createWrapper();
    renderHook(() => useLessonSession(), { wrapper: Wrapper });

    await startIntro(store);

    expect(store.get(lessonSetupAtom)?.amounts).toEqual({ untouched: 2, learn: 0, review: 0, total: 2 });
    expect(shownFront(store)).toBe("First question");

    grade(store, GRADE.good);

    await waitFor(() => {
      expect(store.get(lessonUploadLogAtom)).toEqual({ 0: "success" });
    });
    expect(host.getLessonData).not.toHaveBeenCalled();
    expect(host.submit).not.toHaveBeenCalled();
  });

  it("brings back a card graded Again within the intro, and not one graded Good", async () => {
    const { store, Wrapper } = createWrapper();
    renderHook(() => useLessonSession(), { wrapper: Wrapper });

    await startIntro(store);

    grade(store, GRADE.again);
    grade(store, GRADE.good);

    expect(store.get(lessonPhaseAtom)).toBe("studying");
    expect(shownFront(store)).toBe("First question");
    expect(store.get(lessonSessionCardsAtom)).toHaveLength(3);
  });

  it("opens a real lesson after the intro on the host's data", async () => {
    const { store, Wrapper } = createWrapper();
    const { result } = renderHook(() => useLessonSession(), { wrapper: Wrapper });

    await startIntro(store);
    act(() => {
      result.current.closeLesson();
    });

    act(() => {
      store.set(openLessonAtom, { type: "total", deckId: testId(7) });
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    expect(store.get(lessonSetupAtom)?.available).toEqual(HOST_LESSONS.total);
  });

  it("keeps the open intro's cards when the intro is opened again", async () => {
    const { store, Wrapper } = createWrapper();
    renderHook(() => useLessonSession(), { wrapper: Wrapper });

    await startIntro(store);
    const openHost = store.get(lessonIntroHostAtom);

    act(() => {
      store.set(openLessonIntroAtom, [{ front: "Other question", back: "Other answer" }]);
    });

    expect(store.get(lessonIntroHostAtom)).toBe(openHost);
  });

  it("shows every card again when it is due, with longer intervals than the first pass", async () => {
    const { store, Wrapper } = createWrapper();
    renderHook(() => useLessonSession(), { wrapper: Wrapper });

    await startIntro(store);
    const firstGoodDelay = gradeDelay(store, GRADE.good);
    grade(store, GRADE.good);
    grade(store, GRADE.easy);
    expect(store.get(lessonPhaseAtom)).toBe("finished");

    await continueToSecondPass(store);

    expect(store.get(lessonPhaseAtom)).toBe("studying");
    expect(store.get(lessonRequestAtom)?.introPass).toBe("second");
    expect(store.get(lessonSessionCardsAtom)).toHaveLength(2);
    expect(shownFront(store)).toBe("First question");
    expect(gradeDelay(store, GRADE.good)).toBeGreaterThan(firstGoodDelay);
  });

  it("stays on the first pass until its last grade has reached the intro host", async () => {
    const { store, Wrapper } = createWrapper();
    renderHook(() => useLessonSession(), { wrapper: Wrapper });

    await startIntro(store);
    grade(store, GRADE.good);
    act(() => {
      store.set(submitLessonCardAtom);
      store.set(selectLessonGradeAtom, GRADE.good);
      store.set(continueLessonIntroAtom);
    });

    expect(store.get(lessonPhaseAtom)).toBe("finished");
    expect(store.get(lessonRequestAtom)?.introPass).toBe("first");
  });
});

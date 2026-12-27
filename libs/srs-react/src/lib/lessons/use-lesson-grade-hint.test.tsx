import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Onboarding, Queries } from "@koloda/core-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCard,
  createLessonData,
  createLessonsResult,
  createQueryClient,
  createTodaysReviewTotals,
  testId,
} from "../../test/test-helpers";
import { openLessonAtom, selectLessonGradeAtom, submitLessonCardAtom, submitLessonSetupAtom } from "./lesson-actions";
import { openLessonIntroAtom } from "./lesson-intro-host";
import { lessonContentAtom, lessonNextDueAtAtom, lessonPhaseAtom } from "./lesson-selectors";
import { lessonGradeHintAtom, useLessonGradeHint } from "./use-lesson-grade-hint";
import { useLessonSession } from "./use-lesson-session";

const STORAGE_KEY = "koloda-onboarding";

const GRADE = { again: 0, good: 2 } as const;

function buildHostQueries(hasCards: boolean): Queries {
  const queries: Partial<Queries> = {
    getSettingsQuery: (name) => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: async () => createTodaysReviewTotals(),
    }),
    getLessonsQuery: (filters) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: async () => createLessonsResult({ total: { untouched: 2, total: 2 } }),
    }),
    getLessonDataQuery: (params) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: async () =>
        hasCards ? createLessonData({ cards: [createCard({ id: testId(1) }), createCard({ id: testId(2) })] }) : null,
    }),
    submitLessonResultMutation: () => ({ mutationFn: async () => undefined }),
  };
  return queries as Queries;
}

function renderLesson(stored: Onboarding | null, { hasCards = true } = {}) {
  if (stored) localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  const store = createStore();
  const queryClient = createQueryClient();
  store.set(queriesAtom, buildHostQueries(hasCards));

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </QueryClientProvider>
    );
  }

  const { result } = renderHook(
    () => {
      useLessonGradeHint();
      return useLessonSession();
    },
    { wrapper: Wrapper },
  );
  return { store, closeLesson: () => act(() => result.current.closeLesson()) };
}

async function openRealLesson(store: ReturnType<typeof createStore>) {
  act(() => {
    store.set(openLessonAtom, { type: "total", deckId: testId(7) });
  });
  await waitFor(() => {
    expect(store.get(lessonPhaseAtom)).toBe("configuring");
  });
}

async function studyRealLesson(store: ReturnType<typeof createStore>) {
  await openRealLesson(store);
  act(() => {
    store.set(submitLessonSetupAtom);
  });
  await waitFor(() => {
    expect(store.get(lessonPhaseAtom)).toBe("studying");
  });
}

afterEach(() => {
  localStorage.clear();
});

describe("useLessonGradeHint", () => {
  it("hints at the grades on the first real lesson after a skipped intro, and not on the next", async () => {
    const { store, closeLesson } = renderLesson({ intro: "skipped" });

    await studyRealLesson(store);
    await waitFor(() => {
      expect(store.get(lessonGradeHintAtom)).toBe(true);
    });
    closeLesson();

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({ intro: "skipped", gradeHint: "shown" });

    await studyRealLesson(store);
    await act(async () => {});
    expect(store.get(lessonGradeHintAtom)).toBe(false);
  });

  it("keeps the hints a quit left behind until a lesson reaches its cards", async () => {
    const { store, closeLesson } = renderLesson({ intro: "skipped", gradeHint: "showing" });

    await openRealLesson(store);
    closeLesson();

    await studyRealLesson(store);
    expect(store.get(lessonGradeHintAtom)).toBe(true);
    closeLesson();

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({ intro: "skipped", gradeHint: "shown" });
  });

  it("keeps the hints a quit left behind through a lesson whose load matches no cards", async () => {
    const { store, closeLesson } = renderLesson({ intro: "skipped", gradeHint: "showing" }, { hasCards: false });

    await openRealLesson(store);
    act(() => {
      store.set(submitLessonSetupAtom);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("finished");
    });
    closeLesson();

    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({ intro: "skipped", gradeHint: "showing" });
  });

  it.each([
    { state: "a completed intro", stored: { intro: "completed" } as const },
    { state: "no onboarding state", stored: null },
  ])("gives no hint on a device with $state", async ({ stored }) => {
    const { store } = renderLesson(stored);

    await studyRealLesson(store);
    await act(async () => {});

    expect(store.get(lessonGradeHintAtom)).toBe(false);
  });

  it("gives no hint in the intro itself, and keeps it for the first real lesson", async () => {
    const { store, closeLesson } = renderLesson({ intro: "offered" });
    act(() => {
      store.set(openLessonIntroAtom, [{ front: "Question", back: "Answer" }]);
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
    await act(async () => {});
    expect(store.get(lessonGradeHintAtom)).toBe(false);

    closeLesson();
    await studyRealLesson(store);

    await waitFor(() => {
      expect(store.get(lessonGradeHintAtom)).toBe(true);
    });
  });
});

describe("lessonNextDueAtAtom", () => {
  it("is the earliest due date among the cards graded in the lesson", async () => {
    // A due date counts from the grade; the clock stands still so that it is the one shown before the grade.
    vi.useFakeTimers({ toFake: ["Date"] });
    const { store } = renderLesson(null);
    await studyRealLesson(store);
    const dueOf = (gradeIndex: number) => store.get(lessonContentAtom)?.grades[gradeIndex]?.card.dueAt.getTime();

    const againDue = dueOf(GRADE.again);
    act(() => {
      store.set(submitLessonCardAtom);
      store.set(selectLessonGradeAtom, GRADE.again);
    });
    act(() => {
      store.set(submitLessonCardAtom);
      store.set(selectLessonGradeAtom, GRADE.good);
    });

    expect(store.get(lessonNextDueAtAtom)).toBe(againDue);
  });
});

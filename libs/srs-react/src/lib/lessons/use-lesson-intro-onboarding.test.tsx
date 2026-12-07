import { onboardingAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Onboarding, Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  createLessonData,
  createLessonsResult,
  createQueryClient,
  createTodaysReviewTotals,
  testId,
} from "../../test/test-helpers";
import { openLessonAtom, selectLessonGradeAtom, submitLessonCardAtom, submitLessonSetupAtom } from "./lesson-actions";
import { continueLessonIntroAtom } from "./lesson-intro-host";
import { lessonPhaseAtom, lessonRequestAtom, lessonSessionCardsAtom, lessonUploadLogAtom } from "./lesson-selectors";
import { useLessonIntroOnboarding } from "./use-lesson-intro-onboarding";
import { useLessonSession } from "./use-lesson-session";

i18n.loadAndActivate({ locale: "en", messages: {} });

const STORAGE_KEY = "koloda-onboarding";

const GRADE_GOOD = 2;

function buildHostQueries(): Queries {
  const queries: Partial<Queries> = {
    getSettingsQuery: (name) => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: async () => createTodaysReviewTotals(),
    }),
    getLessonsQuery: (filters) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: async () => createLessonsResult({ total: { untouched: 1, total: 1 } }),
    }),
    getLessonDataQuery: (params) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: async () => createLessonData(),
    }),
    submitLessonResultMutation: () => ({ mutationFn: async () => undefined }),
  };
  return queries as Queries;
}

function renderOnboarding(stored: Onboarding | null) {
  if (stored) localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  const store = createStore();
  const queryClient = createQueryClient();
  store.set(queriesAtom, buildHostQueries());

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>
    );
  }

  const { result } = renderHook(
    () => {
      useLessonIntroOnboarding();
      return useLessonSession();
    },
    { wrapper: Wrapper },
  );
  return { store, result };
}

function storedOnboarding() {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

afterEach(() => {
  localStorage.clear();
});

describe("useLessonIntroOnboarding", () => {
  it("opens the intro by itself while it is offered", async () => {
    const { store } = renderOnboarding({ intro: "offered" });

    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
    expect(store.get(lessonRequestAtom)?.introPass).toBe("first");
  });

  it.each([
    { state: "no onboarding state", stored: null },
    { state: "a skipped intro", stored: { intro: "skipped" } as const },
    { state: "a completed intro", stored: { intro: "completed" } as const },
  ])("does not open the intro on a device with $state", async ({ stored }) => {
    const { store } = renderOnboarding(stored);

    await act(async () => {});

    expect(store.get(lessonPhaseAtom)).toBe("closed");
  });

  it("skips the intro for good when it is closed before its finish", async () => {
    const { store, result } = renderOnboarding({ intro: "offered" });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    act(() => {
      result.current.closeLesson();
    });
    await act(async () => {});

    expect(store.get(lessonPhaseAtom)).toBe("closed");
    expect(storedOnboarding()).toEqual({ intro: "skipped" });
  });

  it("marks the intro completed on its finish screen, and closing keeps it so", async () => {
    const { store, result } = renderOnboarding({ intro: "offered" });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });
    act(() => {
      store.set(submitLessonSetupAtom);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("studying");
    });
    const cardCount = store.get(lessonSessionCardsAtom)?.length ?? 0;
    const gradeEveryCard = () => {
      for (let i = 0; i < cardCount; i++) {
        act(() => {
          store.set(submitLessonCardAtom);
          store.set(selectLessonGradeAtom, GRADE_GOOD);
        });
      }
    };
    gradeEveryCard();
    await waitFor(() => {
      expect(Object.keys(store.get(lessonUploadLogAtom))).toHaveLength(cardCount);
    });
    act(() => {
      store.set(continueLessonIntroAtom);
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("studying");
    });
    gradeEveryCard();

    await waitFor(() => {
      expect(storedOnboarding()).toEqual({ intro: "completed" });
    });

    act(() => {
      result.current.closeLesson();
    });
    await act(async () => {});

    expect(storedOnboarding()).toEqual({ intro: "completed" });
    expect(store.get(lessonPhaseAtom)).toBe("closed");
  });

  it("waits for an open lesson to close before it opens the intro", async () => {
    const { store, result } = renderOnboarding(null);
    act(() => {
      store.set(openLessonAtom, { type: "total", deckId: testId(7) });
    });
    await waitFor(() => {
      expect(store.get(lessonPhaseAtom)).toBe("configuring");
    });

    act(() => {
      store.set(onboardingAtom, { intro: "offered" });
    });
    expect(store.get(lessonRequestAtom)?.introPass).toBeUndefined();

    act(() => {
      result.current.closeLesson();
    });

    await waitFor(() => {
      expect(store.get(lessonRequestAtom)?.introPass).toBe("first");
    });
  });
});

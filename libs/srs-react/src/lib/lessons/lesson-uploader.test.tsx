import type { Queries } from "@koloda/core-react";
import type { LessonResultData } from "@koloda/srs";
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
import {
  closeLessonStateAtom,
  initializeLessonAtom,
  openLessonAtom,
  receiveLessonDataAtom,
  selectLessonGradeAtom,
  submitLessonCardAtom,
  submitLessonSetupAtom,
} from "./lesson-actions";
import { lessonUploadLogAtom, lessonUploadQueueAtom } from "./lesson-selectors";
import { lessonStateAtom } from "./lesson-store";
import { useLessonUploader } from "./lesson-uploader";

const REQUEST = { type: "total" as const, deckId: testId(7) };

function initializePayload() {
  return {
    request: REQUEST,
    learnAheadLimit: [0, 30] as [number, number],
    lessons: createLessonsResult({
      total: {
        untouched: 5,
        learn: 4,
        review: 8,
        total: 17,
      },
    }),
    todayReviewTotals: createTodaysReviewTotals({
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
    }),
  };
}

function enqueueUploads(store: ReturnType<typeof createStore>, cardIds: number[]) {
  store.set(openLessonAtom, REQUEST);
  store.set(initializeLessonAtom, initializePayload());
  store.set(submitLessonSetupAtom);
  store.set(
    receiveLessonDataAtom,
    createLessonData({
      cards: cardIds.map((n) => createCard({ id: testId(n) })),
    }),
  );
  for (const _ of cardIds) {
    store.set(submitLessonCardAtom);
    store.set(selectLessonGradeAtom, 2);
  }
}

describe("useLessonUploader", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uploads queue items in order and settles each before the next", async () => {
    const submitted: LessonResultData[] = [];
    const pending: Array<{ resolve: () => void }> = [];
    const store = createStore();
    const queryClient = createQueryClient();
    const queries = {
      submitLessonResultMutation: () => ({
        mutationFn: (data: LessonResultData) => {
          submitted.push(data);
          return new Promise<undefined>((resolve) => {
            pending.push({ resolve: () => resolve(undefined) });
          });
        },
      }),
    } as unknown as Queries;

    enqueueUploads(store, [1, 2]);
    expect(store.get(lessonStateAtom).upload.queue).toHaveLength(2);
    const first = store.get(lessonUploadQueueAtom)[0];
    const secondIndex = store.get(lessonStateAtom).upload.queue[1]?.index;
    expect(first?.index).toBe(0);
    expect(secondIndex).toBe(1);

    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    }

    renderHook(() => useLessonUploader(queries), { wrapper: Wrapper });

    await waitFor(() => {
      expect(submitted).toHaveLength(1);
    });
    expect(submitted[0]?.card.id).toBe(first?.card.id);
    expect(submitted[0]?.review.cardId).toBe(first?.review.cardId);

    await act(async () => {
      pending[0]?.resolve();
    });

    await waitFor(() => {
      expect(store.get(lessonUploadLogAtom)[0]).toBe("success");
      expect(store.get(lessonUploadQueueAtom)[0]?.index).toBe(1);
      expect(submitted).toHaveLength(2);
    });
    expect(submitted[1]?.review.cardId).toBe(testId(2));

    await act(async () => {
      pending[1]?.resolve();
    });

    await waitFor(() => {
      expect(store.get(lessonUploadLogAtom)[1]).toBe("success");
      expect(store.get(lessonStateAtom).upload.queue).toEqual([]);
    });
  });

  it("marks a failed save as an error, does not retry it, and moves on to the next result", async () => {
    const submitted: LessonResultData[] = [];
    const pending: Array<{ resolve: () => void; reject: () => void }> = [];
    const store = createStore();
    const queryClient = createQueryClient();
    const queries = {
      submitLessonResultMutation: () => ({
        mutationFn: (data: LessonResultData) => {
          submitted.push(data);
          return new Promise<undefined>((resolve, reject) => {
            pending.push({ resolve: () => resolve(undefined), reject: () => reject(new Error("save failed")) });
          });
        },
      }),
    } as unknown as Queries;
    enqueueUploads(store, [1, 2]);

    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    }

    renderHook(() => useLessonUploader(queries), { wrapper: Wrapper });
    await waitFor(() => {
      expect(submitted).toHaveLength(1);
    });

    await act(async () => {
      pending[0]?.reject();
    });
    await waitFor(() => {
      expect(store.get(lessonUploadLogAtom)[0]).toBe("error");
      expect(submitted).toHaveLength(2);
    });
    expect(submitted[1]?.review.cardId).toBe(testId(2));

    await act(async () => {
      pending[1]?.resolve();
    });
    await waitFor(() => {
      expect(store.get(lessonUploadLogAtom)[1]).toBe("success");
      expect(store.get(lessonStateAtom).upload.queue).toEqual([]);
    });
    expect(submitted).toHaveLength(2);
  });

  it("saves the rest in order after the lesson closes and its screen goes, and settles nothing in the next lesson", async () => {
    const submitted: string[] = [];
    const pending: Array<() => void> = [];
    const store = createStore();
    const queryClient = createQueryClient();
    const queries = {
      submitLessonResultMutation: () => ({
        mutationFn: ({ card }: LessonResultData) => {
          submitted.push(card.id);
          return new Promise<undefined>((resolve) => pending.push(() => resolve(undefined)));
        },
      }),
    } as unknown as Queries;
    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    }
    const finishSave = (n: number) =>
      act(async () => {
        pending[n]?.();
      });
    enqueueUploads(store, [1, 2, 3]);
    const { unmount } = renderHook(() => useLessonUploader(queries), { wrapper: Wrapper });
    await waitFor(() => expect(submitted).toHaveLength(1));

    act(() => store.set(closeLessonStateAtom));
    unmount();
    // The next lesson's first result has the same index as the one still being saved.
    enqueueUploads(store, [4]);
    renderHook(() => useLessonUploader(queries), { wrapper: Wrapper });
    for (const n of [0, 1, 2]) {
      await finishSave(n);
      await waitFor(() => expect(submitted).toHaveLength(n + 2));
      expect(store.get(lessonUploadLogAtom)).toEqual({});
    }

    expect(submitted).toEqual([1, 2, 3, 4].map(testId));
    await finishSave(3);
    await waitFor(() => expect(store.get(lessonUploadLogAtom)).toEqual({ 0: "success" }));
  });

  it("goes on saving while the window is hidden", async () => {
    const submitted: string[] = [];
    const pending: Array<() => void> = [];
    const store = createStore();
    const queryClient = createQueryClient();
    const queries = {
      submitLessonResultMutation: () => ({
        mutationFn: ({ card }: LessonResultData) => {
          submitted.push(card.id);
          return new Promise<undefined>((resolve) => pending.push(() => resolve(undefined)));
        },
      }),
    } as unknown as Queries;
    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    }
    enqueueUploads(store, [1, 2]);
    renderHook(() => useLessonUploader(queries), { wrapper: Wrapper });
    await waitFor(() => expect(submitted).toHaveLength(1));

    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => pending[0]?.());

    await waitFor(() => expect(submitted).toEqual([1, 2].map(testId)));
  });
});

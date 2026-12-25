import { onboardingAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { LessonResultData } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCard,
  createLessonData,
  createLessonsResult,
  createQueryClient,
  createTodaysReviewTotals,
  testId,
} from "../../test/test-helpers";
import { Lesson } from "./lesson";
import {
  openLessonAtom,
  selectLessonGradeAtom,
  submitLessonCardAtom,
  submitLessonSetupAtom,
  updateLessonAmountAtom,
} from "./lesson-actions";
import { lessonContentAtom, lessonPhaseAtom } from "./lesson-selectors";
import { useLessonBackConfirmation } from "./use-lesson-back-confirmation";
import { useLessonIntroOnboarding } from "./use-lesson-intro-onboarding";

vi.mock("@number-flow/react", () => ({ default: ({ value }: { value?: unknown }) => String(value) }));

i18n.loadAndActivate({ locale: "en", messages: {} });

function Dashboard() {
  useLessonIntroOnboarding();
  useLessonBackConfirmation();
  return <Lesson />;
}

// WHY: memory history runs no blockers on Back, so the page is on the real history of jsdom's window.
let history: ReturnType<typeof createHashHistory>;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  history = createHashHistory();
});

afterEach(() => {
  history.destroy();
  localStorage.clear();
  vi.unstubAllGlobals();
});

/** The lesson dialog on a page reached from the Decks page. Each save waits in `pending`. */
async function openDashboard() {
  const store = createStore();
  const pending: Array<() => void> = [];
  const save = vi.fn((_data: LessonResultData) => new Promise<void>((resolve) => pending.push(resolve)));
  const counts = createLessonsResult({ total: { untouched: 0, learn: 0, review: 3, total: 3 } });
  store.set(queriesAtom, {
    getSettingsQuery: (name: "learning") => ({
      queryKey: queryKeys.settings.detail(name),
      queryFn: async () => null,
    }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: queryKeys.lessons.todayReviewTotals(),
      queryFn: async () => createTodaysReviewTotals(),
    }),
    getLessonsQuery: (filters: undefined) => ({
      queryKey: queryKeys.lessons.all(filters),
      queryFn: async () => counts,
    }),
    getLessonDataQuery: (params: never) => ({
      queryKey: queryKeys.lessons.data(params),
      queryFn: async () => createLessonData({ cards: [1, 2, 3].map((n) => createCard({ id: testId(n) })) }),
    }),
    submitLessonResultMutation: () => ({ mutationFn: save }),
  } as unknown as Queries);

  const root = createRootRoute({ component: Outlet });
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      page("/decks", () => <p>Decks page</p>),
      page("/dashboard", Dashboard),
      page("/statistics", () => <p>Statistics page</p>),
    ]),
    history,
  });
  const go = (to: string) => act(() => router.navigate({ to } as never));
  await go("/decks");
  await go("/dashboard");
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <RouterProvider router={router as never} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  await waitFor(() => expect(router.state.status).toBe("idle"));
  return { store, save, pending, go };
}

/** Studying the second card of three, with the grade of the first still being saved. */
async function studyOnDashboard() {
  const dashboard = await openDashboard();
  const { store, save } = dashboard;
  await act(async () => store.set(openLessonAtom, { type: "review" }));
  await waitFor(() => expect(store.get(lessonPhaseAtom)).toBe("configuring"));
  act(() => {
    store.set(updateLessonAmountAtom, { type: "review", value: 3 });
    store.set(submitLessonSetupAtom);
  });
  await waitFor(() => expect(store.get(lessonPhaseAtom)).toBe("studying"));
  act(() => {
    store.set(submitLessonCardAtom);
    store.set(selectLessonGradeAtom, 2);
  });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  return dashboard;
}

describe("leaving the page of an open lesson", () => {
  it("asks on Back and keeps the page and the card, and End session closes only the lesson", async () => {
    const { store } = await studyOnDashboard();

    act(() => window.history.back());
    fireEvent.click(await screen.findByRole("button", { name: "lesson.content.termination.refuse" }));
    await waitFor(() => expect(window.location.hash).toBe("#/dashboard"));
    expect(store.get(lessonPhaseAtom)).toBe("studying");
    expect(store.get(lessonContentAtom)?.card.id).toBe(testId(2));
    // WHY: the confirmation fades out with its buttons still in place; the next one must be a new one.
    await waitFor(() => expect(screen.queryByRole("button", { name: "lesson.content.termination.accept" })).toBeNull());

    act(() => window.history.back());
    fireEvent.click(await screen.findByRole("button", { name: "lesson.content.termination.accept" }));
    await waitFor(() => expect(window.location.hash).toBe("#/dashboard"));
    expect(store.get(lessonPhaseAtom)).toBe("closed");
    expect(screen.queryByText("Decks page")).toBeNull();
  });

  it("closes the lesson when the page goes away without asking, and saves the grade on its way once", async () => {
    const { store, save, pending, go } = await studyOnDashboard();

    await go("/statistics");
    expect(await screen.findByText("Statistics page")).toBeTruthy();
    expect(store.get(lessonPhaseAtom)).toBe("closed");

    await go("/dashboard");
    await waitFor(() => expect(screen.queryByText("Statistics page")).toBeNull());
    expect(store.get(lessonPhaseAtom)).toBe("closed");
    await act(async () => pending[0]?.());
    expect(save.mock.calls.map(([{ card }]) => card.id)).toEqual([testId(1)]);
  });

  it("skips the intro for good when Back leaves its invitation", async () => {
    const { store, go } = await openDashboard();
    act(() => store.set(onboardingAtom, { intro: "offered" }));
    await waitFor(() => expect(store.get(lessonPhaseAtom)).toBe("configuring"));

    act(() => window.history.back());
    expect(await screen.findByText("Decks page")).toBeTruthy();
    await go("/dashboard");
    await waitFor(() => expect(screen.queryByText("Decks page")).toBeNull());

    expect(store.get(onboardingAtom)).toEqual({ intro: "skipped" });
    expect(store.get(lessonPhaseAtom)).toBe("closed");
  });
});

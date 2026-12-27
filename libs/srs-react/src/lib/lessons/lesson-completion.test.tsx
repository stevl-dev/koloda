import { langAtom, onboardingAtom } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createLessonData,
  createLessonsResult,
  createQueryClient,
  createTodaysReviewTotals,
} from "../../test/test-helpers";
import {
  initializeLessonAtom,
  openLessonAtom,
  receiveLessonDataAtom,
  selectLessonGradeAtom,
  submitLessonCardAtom,
  submitLessonSetupAtom,
} from "./lesson-actions";
import { LessonCompletion } from "./lesson-completion";
import { lessonPhaseAtom } from "./lesson-selectors";

i18n.loadAndActivate({ locale: "en", messages: {} });

const GRADED_AT = new Date("2024-01-01T12:00:00Z");
const GRADE_AGAIN = 0;

function finishFirstRealLesson() {
  const store = createStore();
  const request = { type: "total" } as const;
  store.set(onboardingAtom, { intro: "skipped", gradeHint: "showing" });
  store.set(openLessonAtom, request);
  store.set(initializeLessonAtom, {
    request,
    learnAheadLimit: undefined,
    lessons: createLessonsResult({ total: { untouched: 1, total: 1 } }),
    todayReviewTotals: createTodaysReviewTotals(),
  });
  store.set(submitLessonSetupAtom);
  store.set(receiveLessonDataAtom, createLessonData());
  store.set(submitLessonCardAtom);
  store.set(selectLessonGradeAtom, GRADE_AGAIN);
  expect(store.get(lessonPhaseAtom)).toBe("finished");
  return store;
}

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("LessonCompletion", () => {
  // "Again" on a new card brings it back in one minute.
  it.each([
    {
      name: "says when the first card comes back while that is ahead",
      lang: "en",
      secondsLater: 59,
      hints: ["lesson.hint.next-due in 1 second"],
    },
    {
      name: "inflects the Russian unit after its preposition",
      lang: "ru",
      secondsLater: 59,
      hints: ["lesson.hint.next-due через 1 секунду"],
    },
    { name: "gives no return time once the first card is due", lang: "en", secondsLater: 60, hints: [] },
  ])("$name", ({ lang, secondsLater, hints }) => {
    vi.useFakeTimers({ toFake: ["Date"], now: GRADED_AT });
    const store = finishFirstRealLesson();
    store.set(langAtom, lang);
    vi.setSystemTime(GRADED_AT.getTime() + secondsLater * 1000);

    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={createQueryClient()}>
          <JotaiProvider store={store}>
            <LessonCompletion />
          </JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );

    expect(screen.getByText("lesson.completion.message")).toBeTruthy();
    expect(screen.queryAllByText(/next-due/).map((hint) => hint.textContent)).toEqual(hints);
  });
});

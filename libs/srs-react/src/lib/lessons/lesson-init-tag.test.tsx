import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it } from "vitest";
import { createLessonsResult, createQueryClient, createTodaysReviewTotals, testId } from "../../test/test-helpers";
import { initializeLessonAtom, openLessonAtom } from "./lesson-actions";
import { LessonInitTag } from "./lesson-init-tag";
import { lessonRequestAtom } from "./lesson-selectors";

i18n.loadAndActivate({ locale: "en", messages: {} });

const REQUEST = { type: "total" as const, deckId: testId(7) };

function setup(tags: string[]) {
  const store = createStore();
  store.set(queriesAtom, {
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
  } as unknown as Queries);
  act(() => {
    store.set(openLessonAtom, REQUEST);
    store.set(initializeLessonAtom, {
      request: REQUEST,
      learnAheadLimit: undefined,
      lessons: createLessonsResult({ tags }),
      todayReviewTotals: createTodaysReviewTotals(),
    });
  });
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <LessonInitTag />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  return store;
}

describe("LessonInitTag", () => {
  it("offers every card and the scope's tags as a tree, and narrows the lesson to the chosen tag", () => {
    const store = setup(["japanese::grammar", "verbs"]);

    fireEvent.click(screen.getByRole("button", { name: /lesson.init.tag.label/ }));
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["lesson.init.tag.none", "japanesejapanese", "grammarjapanese::grammar", "verbsverbs"]);
    fireEvent.click(screen.getByRole("option", { name: /^grammar/ }));

    expect(store.get(lessonRequestAtom)?.tag).toBe("japanese::grammar");
  });

  it("goes back to every card", () => {
    const store = setup(["verbs"]);
    fireEvent.click(screen.getByRole("button", { name: /lesson.init.tag.label/ }));
    fireEvent.click(screen.getByRole("option", { name: /^verbs/ }));
    expect(store.get(lessonRequestAtom)?.tag).toBe("verbs");

    fireEvent.click(screen.getByRole("button", { name: /lesson.init.tag.label/ }));
    fireEvent.click(screen.getByRole("option", { name: "lesson.init.tag.none" }));

    expect(store.get(lessonRequestAtom)?.tag).toBeUndefined();
  });

  it("shows nothing when no card in scope has tags", () => {
    setup([]);

    expect(screen.queryByText("lesson.init.tag.label")).toBeNull();
  });
});

import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { expect, it, vi } from "vitest";
import { createLessonsResult, createQueryClient, createTodaysReviewTotals } from "../../test/test-helpers";
import { initializeLessonAtom, openLessonAtom } from "./lesson-actions";
import { LessonInitAmountInput } from "./lesson-init-amount-input";
import { lessonAmountsAtom } from "./lesson-selectors";

vi.mock("@number-flow/react", () => ({ default: ({ value }: { value?: unknown }) => String(value) }));

i18n.loadAndActivate({ locale: "en", messages: {} });

it("takes whole numbers and leaves the amount as it was for a fraction", () => {
  const store = createStore();
  store.set(queriesAtom, {
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
  } as unknown as Queries);
  const request = { type: "total" as const };
  store.set(openLessonAtom, request);
  store.set(initializeLessonAtom, {
    request,
    learnAheadLimit: undefined,
    lessons: createLessonsResult({ total: { untouched: 9, total: 9 } }),
    todayReviewTotals: createTodaysReviewTotals(),
  });
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <LessonInitAmountInput type="untouched" />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );

  const input = screen.getByRole("textbox");
  const enter = (value: string) => {
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    return store.get(lessonAmountsAtom)?.untouched;
  };

  expect(enter("3")).toBe(3);
  expect(enter("1.5")).toBe(3);
});

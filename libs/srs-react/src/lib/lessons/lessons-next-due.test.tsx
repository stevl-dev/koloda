import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { LessonAmounts } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createLessonsResult, createQueryClient } from "../../test/test-helpers";
import { Lessons } from "./lessons";

vi.mock("./lesson", () => ({ Lesson: () => null }));
vi.mock("./lessons-list", () => ({ LessonsList: () => "counts" }));
vi.mock("./lessons-table", () => ({ LessonsTable: () => "counts" }));
// WHY: QueryState swaps its loading state for the data only after an exit animation, which jsdom does not finish
// reliably across cases.
vi.mock("@koloda/ui", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  QueryState: ({ query, children }: { query: { data?: unknown }; children: (data: unknown) => ReactNode }) =>
    query.data ? children(query.data) : null,
}));

i18n.loadAndActivate({ locale: "en", messages: {} });

const HOUR_MS = 60 * 60 * 1000;

describe("Lessons next due time", () => {
  it.each([
    { state: "nothing is due", total: { untouched: 0, learn: 0, review: 0, total: 0 }, isShown: true },
    { state: "a card is due", total: { untouched: 0, learn: 0, review: 1, total: 1 }, isShown: false },
  ])("says when the next card is due only when $state", async ({ total, isShown }) => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const nextDueAt = new Date(Date.now() + 14 * HOUR_MS);
    const store = createStore();
    store.set(queriesAtom, {
      getLessonsQuery: () => ({
        queryKey: queryKeys.lessons.all(),
        queryFn: async () => ({ ...createLessonsResult({ total: total as LessonAmounts }), nextDueAt }),
      }),
    } as unknown as Queries);

    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={createQueryClient()}>
          <JotaiProvider store={store}>
            <Lessons />
          </JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    expect(await screen.findByText(/counts/)).toBeTruthy();
    expect(screen.queryByText("lessons.next-due 14 hours") !== null).toBe(isShown);
  });
});

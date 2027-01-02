import { DEFAULT_FSRS_ALGORITHM } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "./fake-facade";
import type { FakeFacadeOverrides } from "./fake-facade";

// A lesson of three new cards, as the façade returns it.

export const DECK = "01900000-0000-7000-8000-000000000101";
const TEMPLATE = "01900000-0000-7000-8000-000000000201";
const ALGORITHM = "01900000-0000-7000-8000-000000000301";
export const FRONT = "01900000-0000-7000-8000-000000000401";
export const BACK = "01900000-0000-7000-8000-000000000402";
export const CARDS = ["uno", "dos", "tres"].map((word, i) => ({
  id: `01900000-0000-7000-8000-00000000050${i}`,
  deckId: DECK,
  templateId: TEMPLATE,
  content: { [FRONT]: { text: word }, [BACK]: { text: `answer ${word}` } },
  state: 0,
  dueAt: null,
  stability: 0,
  difficulty: 0,
  scheduledDays: 0,
  learningSteps: 0,
  reps: 0,
  lapses: 0,
  lastReviewedAt: null,
  clozeNumber: 0,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: null,
}));
const NONE = { untouched: 0, learn: 0, review: 0 };
const LIMIT = { value: 100, counts: true };

const responses = {
  // WHY: no learn-ahead window, so a graded card does not come back within this lesson.
  getSettings: () => Promise.resolve(JSON.stringify({ name: "learning", content: { learnAheadLimit: [0, 0] } })),
  getTodaysReviewTotals: () =>
    Promise.resolve(
      JSON.stringify({
        reviewTotals: NONE,
        dailyLimits: { total: 100, untouched: LIMIT, learn: LIMIT, review: LIMIT },
      }),
    ),
  getLessons: () =>
    Promise.resolve(
      JSON.stringify({
        total: { untouched: 3, learn: 0, review: 0, total: 3 },
        decks: [{ id: DECK, title: "Spanish", untouched: 3, learn: 0, review: 0, total: 3 }],
      }),
    ),
  getLessonData: () => lessonData("reveal"),
};

export function lessonData(
  backOperation: "reveal" | "type",
  cards = CARDS,
  frontType: "text" | "markdown" = "text",
  frontOperation: "display" | "cloze" = "display",
) {
  return Promise.resolve(
    JSON.stringify({
      cards,
      decks: [{ id: DECK, title: "Spanish", algorithmId: ALGORITHM, templateId: TEMPLATE }],
      templates: [
        {
          id: TEMPLATE,
          layouts: [
            {
              id: "01900000-0000-7000-8000-0000000000a1",
              items: [
                { field: { id: FRONT, title: "Front", type: frontType, isRequired: true }, operation: frontOperation },
                { field: { id: BACK, title: "Back", type: "text", isRequired: true }, operation: backOperation },
              ],
            },
          ],
        },
      ],
      algorithms: [{ id: ALGORITHM, content: DEFAULT_FSRS_ALGORITHM }],
    }),
  );
}

type ProvidersProps = {
  children: ReactNode;
};

export function providers(overrides: FakeFacadeOverrides = {}) {
  activateLanguage("en");
  const queries = createMobileQueries(fakeFacade({ ...responses, ...overrides }));
  const store = createStore();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return function Providers({ children }: ProvidersProps) {
    return (
      <Provider store={store}>
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={queryClient}>
            <MobileQueriesContext.Provider value={queries}>{children}</MobileQueriesContext.Provider>
          </QueryClientProvider>
        </I18nProvider>
      </Provider>
    );
  };
}

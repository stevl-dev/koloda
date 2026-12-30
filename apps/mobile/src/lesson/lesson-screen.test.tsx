import { DEFAULT_FSRS_ALGORITHM } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { Alert, Platform, Text, TurboModuleRegistry } from "react-native";
import LessonRoute from "../app/lesson";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext, useMobileQueries } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { LessonScreen } from "./lesson-screen";

// WHY: the swipe runs on Reanimated's UI runtime, which Jest lacks; this test grades with the buttons.
jest.mock("./swipeable-card", () => ({
  SwipeableCard: ({ children }: { children: unknown }) => children,
}));

const DECK = "01900000-0000-7000-8000-000000000101";
const TEMPLATE = "01900000-0000-7000-8000-000000000201";
const ALGORITHM = "01900000-0000-7000-8000-000000000301";
const FRONT = "01900000-0000-7000-8000-000000000401";
const BACK = "01900000-0000-7000-8000-000000000402";
const CARDS = ["uno", "dos", "tres"].map((word, i) => ({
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

function lessonData(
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

function providers(overrides: FakeFacadeOverrides = {}) {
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

async function renderLesson(overrides: FakeFacadeOverrides = {}) {
  await render(<LessonScreen type="total" deckId={DECK} onDone={() => {}} />, { wrapper: providers(overrides) });
}

describe("LessonScreen", () => {
  it("runs a three-card lesson with button grades and saves each result through the façade", async () => {
    const submitLessonResult = jest.fn((_data: string) => Promise.resolve());
    await renderLesson({ submitLessonResult });
    await fireEvent.press(await screen.findByText("Start"));

    // The starter algorithm's first step is 1m, which Again keeps; FSRS-7 lengthens Good past the steps to days.
    // WHY: fuzz is on and seeded by card id, so the day count differs between cards.
    for (const word of ["uno", "dos", "tres"]) {
      expect(await screen.findByText(word)).toBeTruthy();
      expect(screen.queryByText(`answer ${word}`)).toBeNull();
      await fireEvent.press(screen.getByText("Continue"));
      expect(screen.getByText(`answer ${word}`)).toBeTruthy();
      expect(screen.getByText("1 minute")).toBeTruthy();
      expect(screen.getByText(/^\d+ days$/)).toBeTruthy();
      await fireEvent.press(screen.getByText("Good"));
    }

    expect(await screen.findByText("Lesson done")).toBeTruthy();
    const results = submitLessonResult.mock.calls.map(([data]) => JSON.parse(data));
    expect(results.map(({ card }) => card.id)).toEqual(CARDS.map(({ id }) => id));
    for (const { card, review } of results) {
      expect(review).toMatchObject({ cardId: card.id, rating: 3, isIgnored: false });
      expect(card.reps).toBe(1);
      expect(typeof card.dueAt).toBe("number");
    }
  });

  it("compares a typed answer after submit and shows the correct value only when it differs", async () => {
    await renderLesson({ getLessonData: () => lessonData("type"), submitLessonResult: () => Promise.resolve() });
    await fireEvent.press(await screen.findByText("Start"));

    // A match ignores case and surrounding whitespace.
    expect(await screen.findByText("uno")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Back"), "  Answer UNO ");
    await fireEvent(screen.getByLabelText("Back"), "submitEditing");
    expect(screen.getByText("Answer UNO", { exact: false })).toBeTruthy();
    expect(screen.queryByText("answer uno")).toBeNull();
    await fireEvent.press(screen.getByText("Good"));

    // A miss shows the typed answer and the correct value.
    expect(await screen.findByText("dos")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Back"), "answer doss");
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("answer doss")).toBeTruthy();
    expect(screen.getByText("answer dos")).toBeTruthy();
  });

  it("skips an empty reveal field, so the card is revealed at once", async () => {
    const cards = CARDS.map((card) => ({ ...card, content: { ...card.content, [BACK]: { text: " " } } }));
    await renderLesson({ getLessonData: () => lessonData("reveal", cards) });
    await fireEvent.press(await screen.findByText("Start"));

    expect(await screen.findByText("Good")).toBeTruthy();
    expect(screen.queryByText("Continue")).toBeNull();
    // WHY: an empty field renders no text to look for; the card holding only the front is what leaves no gap.
    expect(screen.getByLabelText("Card; tap to show the answer").children).toHaveLength(1);
  });

  it("shows a text field as written, and formats only a markdown field", async () => {
    const cards = CARDS.map((card) => ({ ...card, content: { ...card.content, [FRONT]: { text: "*uno*" } } }));
    await renderLesson({ getLessonData: () => lessonData("reveal", cards) });
    await fireEvent.press(await screen.findByText("Start"));
    expect(await screen.findByText("*uno*")).toBeTruthy();
    await screen.unmount();

    await renderLesson({ getLessonData: () => lessonData("reveal", cards, "markdown") });
    await fireEvent.press(await screen.findByText("Start"));
    expect(await screen.findByText("uno")).toBeTruthy();
    expect(screen.queryByText("*uno*")).toBeNull();
  });

  it.each(["text", "markdown"] as const)(
    "hides a cloze card's own deletions in a %s field until submit",
    async (type) => {
      const cards = CARDS.map((card) => ({
        ...card,
        clozeNumber: 2,
        content: { ...card.content, [FRONT]: { text: "{{c1::Paris}} is in {{c2::France::where}}" } },
      }));
      await renderLesson({ getLessonData: () => lessonData("reveal", cards, type, "cloze") });
      await fireEvent.press(await screen.findByText("Start"));

      expect(await screen.findByText("Paris is in [where]")).toBeTruthy();
      await fireEvent.press(screen.getByText("Continue"));
      expect(screen.getByText("Paris is in France")).toBeTruthy();
      expect(screen.getByText("France")).toBeTruthy();
    },
  );

  it("keeps the input of an empty typed field, since typing nothing answers it", async () => {
    const cards = CARDS.map((card) => ({ ...card, content: { ...card.content, [BACK]: { text: "" } } }));
    await renderLesson({ getLessonData: () => lessonData("type", cards) });
    await fireEvent.press(await screen.findByText("Start"));

    expect(await screen.findByLabelText("Back")).toBeTruthy();
    expect(screen.getByText("Continue")).toBeTruthy();
  });

  it("starts from the init screen with the chosen amounts, each capped at what is available", async () => {
    const getLessonData = jest.fn((_params: string) => lessonData("reveal"));
    await renderLesson({ getLessonData });

    // The defaults fill New from the three available new cards.
    const newAmount = await screen.findByLabelText("New");
    expect(newAmount.props.value).toBe("3");

    // An amount above what is available is held to it, and Total follows.
    await fireEvent.changeText(newAmount, "9");
    expect(screen.getByLabelText("New").props.value).toBe("3");
    await fireEvent.changeText(screen.getByLabelText("New"), "-2");
    expect(screen.getByLabelText("New").props.value).toBe("0");
    await fireEvent.changeText(screen.getByLabelText("New"), "0");
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    await fireEvent.press(screen.getByText("Start"));
    expect(getLessonData).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText("New"), "2");
    await fireEvent.press(screen.getByText("Start"));
    expect(await screen.findByText("uno")).toBeTruthy();
    expect(JSON.parse(getLessonData.mock.calls[0][0]).amounts).toEqual({ untouched: 2, learn: 0, review: 0, total: 2 });
  });

  it("shows why a lesson failed to load in place of Done", async () => {
    await renderLesson({ getLessonData: () => Promise.reject(new Error("disk I/O error")) });
    await fireEvent.press(await screen.findByText("Start"));

    // WHY: the façade turns a rejection with no code into the unknown error, keeping its message as the details.
    expect(await screen.findByText("disk I/O error")).toBeTruthy();
    expect(screen.getByText("An error occurred")).toBeTruthy();
    expect(screen.queryByText("Done")).toBeNull();
  });

  it("shows the cards done and left, and how many results failed to save", async () => {
    const submitLessonResult = jest
      .fn((_data: string) => Promise.resolve())
      .mockImplementationOnce(() => Promise.reject(new Error("disk full")));
    await renderLesson({ submitLessonResult });
    await fireEvent.press(await screen.findByText("Start"));

    expect(await screen.findByText("uno")).toBeTruthy();
    expect(screen.getByText("Done 0")).toBeTruthy();
    expect(screen.getByText("Left 3")).toBeTruthy();
    expect(screen.getByRole("progressbar").props.accessibilityValue).toMatchObject({ max: 3, now: 0 });

    await fireEvent.press(screen.getByText("Continue"));
    await fireEvent.press(screen.getByText("Good"));
    expect(await screen.findByText("dos")).toBeTruthy();
    expect(screen.getByText("Done 1")).toBeTruthy();
    expect(screen.getByText("Left 2")).toBeTruthy();
    expect(screen.getByRole("progressbar").props.accessibilityValue).toMatchObject({ max: 3, now: 1 });
    expect(await screen.findByText("Results not saved: 1")).toBeTruthy();
  });
});

describe("Closing a lesson", () => {
  function DeckCards() {
    const { getCardsQuery } = useMobileQueries();
    const { data } = useQuery(getCardsQuery({ deckId: DECK }));
    return <Text>{data ? `${data.length} cards` : "loading"}</Text>;
  }

  it("refreshes the deck's cards once the lesson screen goes, not while it is open", async () => {
    const getCards = jest.fn((_params: string) => Promise.resolve(JSON.stringify(CARDS)));
    const view = await render(
      <>
        <LessonScreen type="total" deckId={DECK} onDone={() => {}} />
        <DeckCards />
      </>,
      { wrapper: providers({ getCards, submitLessonResult: () => Promise.resolve() }) },
    );
    expect(await screen.findByText("3 cards")).toBeTruthy();
    await fireEvent.press(await screen.findByText("Start"));
    await fireEvent.press(await screen.findByText("Continue"));
    await fireEvent.press(screen.getByText("Good"));
    expect(await screen.findByText("dos")).toBeTruthy();
    expect(getCards).toHaveBeenCalledTimes(1);

    // WHY: the empty slot keeps the observer where it was; a remounted observer would refetch whatever the close did.
    await view.rerender(
      <>
        {null}
        <DeckCards />
      </>,
    );
    await waitFor(() => expect(getCards).toHaveBeenCalledTimes(2));
  });

  it("saves the grades still waiting when the screen goes, and refreshes after the last", async () => {
    const getCards = jest.fn((_params: string) => Promise.resolve(JSON.stringify(CARDS)));
    const pending: Array<() => void> = [];
    const submitLessonResult = jest.fn((_data: string) => new Promise<void>((resolve) => pending.push(resolve)));
    const view = await render(
      <>
        <LessonScreen type="total" deckId={DECK} onDone={() => {}} />
        <DeckCards />
      </>,
      { wrapper: providers({ getCards, submitLessonResult }) },
    );
    await fireEvent.press(await screen.findByText("Start"));
    for (const word of ["uno", "dos"]) {
      expect(await screen.findByText(word)).toBeTruthy();
      await fireEvent.press(screen.getByText("Continue"));
      await fireEvent.press(screen.getByText("Good"));
    }
    await waitFor(() => expect(pending).toHaveLength(1));

    await view.rerender(
      <>
        {null}
        <DeckCards />
      </>,
    );
    await act(async () => pending[0]());
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(getCards).toHaveBeenCalledTimes(1);

    await act(async () => pending[1]());
    await waitFor(() => expect(getCards).toHaveBeenCalledTimes(2));
    const saved = submitLessonResult.mock.calls.map(([data]) => JSON.parse(data).card.id);
    expect(saved).toEqual([CARDS[0].id, CARDS[1].id]);
  });
});

describe("Leaving a lesson", () => {
  afterEach(() => jest.restoreAllMocks());

  // Android's dialog module, with the constants React Native's own module has.
  const DIALOG_CONSTANTS = {
    buttonClicked: "buttonClicked",
    dismissed: "dismissed",
    buttonPositive: -1,
    buttonNegative: -2,
  };

  async function openLesson() {
    // WHY: jest-expo runs as iOS; Android's dialog module is what these tests drive.
    jest.replaceProperty(Platform, "OS", "android");
    const showAlert = jest.fn();
    const getEnforcing = TurboModuleRegistry.getEnforcing;
    jest
      .spyOn(TurboModuleRegistry, "getEnforcing")
      .mockImplementation((name: string) =>
        name === "DialogManagerAndroid"
          ? ({ getConstants: () => DIALOG_CONSTANTS, showAlert } as never)
          : getEnforcing(name),
      );
    const result = await renderRouter(
      { _layout: () => <Stack />, index: () => <Text>Lessons</Text>, lesson: LessonRoute },
      { initialUrl: "/", wrapper: providers({ submitLessonResult: () => Promise.resolve() }) },
    );
    await act(() => router.push(`/lesson?type=total&deckId=${DECK}`));
    return { ...result, showAlert };
  }

  function answer(showAlert: jest.Mock, choice: "Continue studying" | "End session" | "dismiss") {
    const [config, , onAction] = showAlert.mock.lastCall;
    if (choice === "dismiss") return act(() => onAction(DIALOG_CONSTANTS.dismissed));
    const buttonKey =
      config.buttonPositive === choice ? DIALOG_CONSTANTS.buttonPositive : DIALOG_CONSTANTS.buttonNegative;
    return act(() => onAction(DIALOG_CONSTANTS.buttonClicked, buttonKey));
  }

  it("asks mid-study with only its two buttons, keeps the card on Continue studying, and leaves on End session", async () => {
    const { showAlert, getPathname } = await openLesson();
    await fireEvent.press(await screen.findByText("Start"));
    expect(await screen.findByText("uno")).toBeTruthy();

    await act(() => router.back());
    expect(showAlert).toHaveBeenCalledTimes(1);
    // WHY: no title and no message, so Android draws no empty block above the buttons.
    expect(showAlert.mock.lastCall[0]).toEqual({
      buttonNegative: "Continue studying",
      buttonPositive: "End session",
      cancelable: true,
    });
    expect(getPathname()).toBe("/lesson");

    // The card stays as it was and can still be revealed.
    await answer(showAlert, "Continue studying");
    expect(screen.getByText("uno")).toBeTruthy();
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("answer uno")).toBeTruthy();

    await act(() => router.back());
    await answer(showAlert, "dismiss");
    expect(getPathname()).toBe("/lesson");
    expect(screen.getByText("answer uno")).toBeTruthy();

    await act(() => router.back());
    expect(showAlert).toHaveBeenCalledTimes(3);
    await answer(showAlert, "End session");
    expect(getPathname()).toBe("/");
  });

  it("leaves the init screen without asking", async () => {
    const { showAlert, getPathname } = await openLesson();
    expect(await screen.findByText("Start")).toBeTruthy();

    await act(() => router.back());
    expect(showAlert).not.toHaveBeenCalled();
    expect(getPathname()).toBe("/");
  });
});

describe("Leaving a lesson on iOS", () => {
  afterEach(() => jest.restoreAllMocks());

  it("asks with an alert, keeps the card on Continue studying, and leaves on End session", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderRouter(
      { _layout: () => <Stack />, index: () => <Text>Lessons</Text>, lesson: LessonRoute },
      { initialUrl: "/", wrapper: providers({ submitLessonResult: () => Promise.resolve() }) },
    );
    await act(() => router.push(`/lesson?type=total&deckId=${DECK}`));
    await fireEvent.press(await screen.findByText("Start"));
    expect(await screen.findByText("uno")).toBeTruthy();

    await act(() => router.back());
    expect(alert).toHaveBeenCalledTimes(1);
    const [, , buttons] = alert.mock.lastCall!;
    expect(buttons?.map(({ text, style }) => ({ text, style }))).toEqual([
      { text: "Continue studying", style: "cancel" },
      { text: "End session", style: "destructive" },
    ]);
    await act(() => buttons![0].onPress!());
    expect(screen.getByText("uno")).toBeTruthy();

    await act(() => router.back());
    await act(() => alert.mock.lastCall![2]![1].onPress!());
    expect(screen.getByText("Lessons")).toBeTruthy();
  });
});

describe("Opening a lesson from a link", () => {
  it("returns to the Lessons tab for a type the app does not have, opening no lesson", async () => {
    const getLessonData = jest.fn(() => new Promise<string>(() => {}));
    const { getPathname } = await renderRouter(
      { _layout: () => <Stack />, index: () => <Text>Lessons</Text>, lesson: LessonRoute },
      { initialUrl: `/lesson?type=everything&deckId=${DECK}`, wrapper: providers({ getLessonData }) },
    );

    expect(await screen.findByText("Lessons")).toBeTruthy();
    expect(getPathname()).toBe("/");
    expect(getLessonData).not.toHaveBeenCalled();
  });
});

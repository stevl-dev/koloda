import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { ReactNode } from "react";
import { BackHandler, Text } from "react-native";
import LessonRoute from "../app/lesson";
import { SheetHost } from "../components/sheet-host";
import { DECK, providers } from "../test/lesson";

// WHY: the swipe runs on Reanimated's UI runtime, which Jest lacks; this test grades with the buttons.
jest.mock("./swipeable-card", () => ({
  SwipeableCard: ({ children }: { children: unknown }) => children,
}));

type WrapperProps = {
  children: ReactNode;
};

async function openLesson() {
  const Providers = providers({ submitLessonResult: () => Promise.resolve() });
  function Wrapper({ children }: WrapperProps) {
    return (
      <Providers>
        <SheetHost>{children}</SheetHost>
      </Providers>
    );
  }
  const view = await renderRouter(
    { _layout: () => <Stack />, index: () => <Text>Lessons</Text>, lesson: LessonRoute },
    { initialUrl: "/", wrapper: Wrapper },
  );
  await act(() => router.push(`/lesson?type=total&deckId=${DECK}`));
  return view;
}

const question = () => screen.queryByRole("button", { name: "End session" });

// The sheet reads nothing of the event.
const BACK_PRESS = {} as never;

describe("Leaving a lesson on Android", () => {
  afterEach(() => jest.restoreAllMocks());

  it("asks mid-study, keeps the card on Continue studying and on Back, and leaves on End session", async () => {
    const listen = jest.spyOn(BackHandler, "addEventListener");
    const { getPathname } = await openLesson();
    await fireEvent.press(await screen.findByText("Start"));
    expect(await screen.findByText("uno")).toBeTruthy();

    await act(() => router.back());
    expect(question()).toBeTruthy();
    expect(getPathname()).toBe("/lesson");

    // The card stays as it was and can still be revealed.
    await fireEvent.press(screen.getByRole("button", { name: "Continue studying" }));
    expect(screen.getByText("uno")).toBeTruthy();
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("answer uno")).toBeTruthy();

    listen.mockClear();
    await act(() => router.back());
    await act(() => void listen.mock.lastCall![1](BACK_PRESS));
    expect(getPathname()).toBe("/lesson");
    expect(screen.getByText("answer uno")).toBeTruthy();

    await act(() => router.back());
    await fireEvent.press(screen.getByRole("button", { name: "End session" }));
    expect(getPathname()).toBe("/");
  });

  it("leaves the init screen without asking", async () => {
    const { getPathname } = await openLesson();
    expect(await screen.findByText("Start")).toBeTruthy();

    await act(() => router.back());

    expect(question()).toBeNull();
    expect(getPathname()).toBe("/");
  });
});

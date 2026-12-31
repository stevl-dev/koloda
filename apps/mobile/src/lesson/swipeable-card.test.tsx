import { fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type * as React from "react";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { CardMarkdown } from "../cards/card-markdown";
import { SWIPE_DISTANCE } from "./swipe-grades";
import { SwipeableCard } from "./swipeable-card";

type TouchEvent = {
  handlerTag: string;
  numberOfTouches: number;
  allTouches: { absoluteX: number; absoluteY: number }[];
};
type TouchConfig = {
  enabled: boolean;
  onTouchesDown: (event: TouchEvent) => void;
  onTouchesMove?: (event: TouchEvent) => void;
  onTouchesUp?: (event: TouchEvent) => void;
};
type PanConfig = TouchConfig & {
  onDeactivate: (event: { translationX: number; translationY: number; canceled: boolean }) => void;
};

const mockPan: { config?: PanConfig } = {};
const mockSideTouch: { config?: TouchConfig } = {};
const mockStates: string[] = [];

// WHY: the gestures and the animations run on the UI thread, which Jest lacks; the test plays the touches itself.
jest.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  GestureStateManager: {
    activate: (handlerTag: string) => mockStates.push(`activate ${handlerTag}`),
    fail: (handlerTag: string) => mockStates.push(`fail ${handlerTag}`),
  },
  usePanGesture: (config: PanConfig) => (mockPan.config = config),
  useManualGesture: (config: TouchConfig) => (mockSideTouch.config = config),
}));
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (callback: (...args: unknown[]) => void, ...args: unknown[]) => callback(...args),
}));
jest.mock("react-native-reanimated", () => {
  const { View, Text: PlainText, ScrollView } = jest.requireActual("react-native");
  const { useState } = jest.requireActual<typeof React>("react");
  return {
    __esModule: true,
    default: { View, Text: PlainText, ScrollView },
    ReduceMotion: { Never: "never", Always: "always", System: "system" },
    useSharedValue: <T,>(value: T) => useState({ value })[0],
    useAnimatedStyle: () => ({}),
    useAnimatedScrollHandler: () => () => {},
    withSpring: (value: number) => value,
    withTiming: (value: number, _options: unknown, done?: (finished: boolean) => void) => {
      done?.(true);
      return value;
    },
  };
});

async function renderCard(content: ReactNode = <Text>uno</Text>) {
  const onSwipe = jest.fn();
  await render(
    <Provider store={createStore()}>
      <SwipeableCard cardKey={0} isEnabled onSwipe={onSwipe} gradeLabels={["Again", "Hard", "Good", "Easy"]}>
        {content}
      </SwipeableCard>
    </Provider>,
  );
  return onSwipe;
}

function touch(handlerTag: string, absoluteX: number, numberOfTouches = 1): TouchEvent {
  return { handlerTag, numberOfTouches, allTouches: [{ absoluteX, absoluteY: 0 }] };
}

// What the pan does with a sideways drag, which starts on the card's formula or beside it.
function dragSideways(isOnFormula: boolean): string[] {
  mockStates.length = 0;
  const { config: side } = mockSideTouch;
  const isTracked = isOnFormula && side!.enabled;
  if (isTracked) side!.onTouchesDown(touch("formula", 0));
  mockPan.config!.onTouchesDown(touch("pan", 0));
  mockPan.config!.onTouchesMove!(touch("pan", -SWIPE_DISTANCE));
  const states = [...mockStates];
  if (isTracked) side!.onTouchesUp!(touch("formula", -SWIPE_DISTANCE, 0));
  return states;
}

describe("a swipe on a revealed card", () => {
  it("grades when the finger lifts past the distance", async () => {
    const onSwipe = await renderCard();
    mockPan.config!.onDeactivate({ translationX: -SWIPE_DISTANCE, translationY: 0, canceled: false });
    expect(onSwipe).toHaveBeenCalledWith(0);
  });

  it("grades nothing when the system takes the touch away", async () => {
    const onSwipe = await renderCard();
    mockPan.config!.onDeactivate({ translationX: -SWIPE_DISTANCE, translationY: 0, canceled: true });
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe("a sideways drag on a revealed card with a formula", () => {
  const formula = () => screen.root!.queryAll((node) => node.type === "RCTScrollView" && node.props.horizontal)[0]!;
  const renderFormula = async (width: number) => {
    await renderCard(<CardMarkdown text="$$x$$" />);
    await fireEvent(formula(), "layout", { nativeEvent: { layout: { width: 300 } } });
    await fireEvent(formula(), "contentSizeChange", width, 40);
  };

  it("scrolls a formula wider than its place, and swipes again beside it", async () => {
    await renderFormula(900);

    expect(formula().props.scrollEnabled).toBe(true);
    expect(dragSideways(true)).toEqual(["fail pan"]);
    expect(dragSideways(false)).toEqual(["activate pan"]);
  });

  it("swipes from a formula that fits, which takes no drag", async () => {
    await renderFormula(300);

    expect(formula().props.scrollEnabled).toBe(false);
    expect(dragSideways(true)).toEqual(["activate pan"]);
  });
});

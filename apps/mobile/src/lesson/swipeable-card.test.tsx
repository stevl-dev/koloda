import { render } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { SWIPE_DISTANCE } from "./swipe-grades";
import { SwipeableCard } from "./swipeable-card";

type PanConfig = {
  onDeactivate: (event: { translationX: number; translationY: number; canceled: boolean }) => void;
};

const mockPan: { config?: PanConfig } = {};

// WHY: the gesture and the animations run on the UI thread, which Jest lacks; the test plays the pan's end itself.
jest.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  GestureStateManager: { activate: () => {}, fail: () => {} },
  usePanGesture: (config: PanConfig) => (mockPan.config = config),
}));
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (callback: (...args: unknown[]) => void, ...args: unknown[]) => callback(...args),
}));
jest.mock("react-native-reanimated", () => {
  const { View, Text: PlainText, ScrollView } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View, Text: PlainText, ScrollView },
    ReduceMotion: { Never: "never", Always: "always", System: "system" },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedStyle: () => ({}),
    useAnimatedScrollHandler: () => () => {},
    withSpring: (value: number) => value,
    withTiming: (value: number, _options: unknown, done?: (finished: boolean) => void) => {
      done?.(true);
      return value;
    },
  };
});

async function renderCard() {
  const onSwipe = jest.fn();
  await render(
    <Provider store={createStore()}>
      <SwipeableCard cardKey={0} isEnabled onSwipe={onSwipe} gradeLabels={["Again", "Hard", "Good", "Easy"]}>
        <Text>uno</Text>
      </SwipeableCard>
    </Provider>,
  );
  return onSwipe;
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

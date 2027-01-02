import { useState } from "react";
import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";

// Stand-ins for the animation and gesture libraries, whose UI runtime Jest does not have. An animation ends at once,
// and a gesture never starts.

type Done = (isFinished: boolean) => void;

export const reanimated = {
  __esModule: true,
  default: { View, Text, ScrollView },
  ReduceMotion: { Never: "never", Always: "always", System: "system" },
  useSharedValue: <T,>(value: T) => useState({ value })[0],
  useAnimatedStyle: () => ({}),
  useAnimatedScrollHandler: () => () => {},
  withSpring: (value: number) => value,
  withTiming: (value: number, _options: unknown, done?: Done) => {
    done?.(true);
    return value;
  },
};

export const worklets = {
  scheduleOnRN: (callback: (...args: unknown[]) => void, ...args: unknown[]) => callback(...args),
};

export const gestures = {
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  GestureStateManager: { activate: () => {}, fail: () => {} },
  usePanGesture: () => ({}),
  useManualGesture: () => ({}),
};

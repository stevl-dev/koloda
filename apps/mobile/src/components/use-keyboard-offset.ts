import { useHeaderHeight } from "expo-router/react-navigation";

/** The `keyboardVerticalOffset` of a pushed screen that keeps its content above the keyboard. */
export function useKeyboardOffset(): number {
  // WHY: the keyboard's position is measured from the top of the window, and the screen's own from under the system's
  // header.
  return useHeaderHeight();
}

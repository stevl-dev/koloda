import { timeoutManager } from "@tanstack/react-query";
import type * as ReactNative from "react-native";
import type * as ExpoUi from "./expo-ui";

// WHY: expo-audio and expo-video reach their native players when imported, which Jest does not have, and every screen
// that shows a card imports them. Here they are inert; a suite that tests playback mocks them itself
// (`cards/card-media.test.tsx`).
jest.mock("expo-audio", () => ({
  useAudioPlayer: () => ({ play: () => {}, pause: () => {}, seekTo: () => Promise.resolve() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, error: null }),
}));

jest.mock("@expo/ui", () => jest.requireActual<typeof ExpoUi>("./expo-ui").expoUi);
jest.mock(
  "@expo/ui/community/segmented-control",
  () => jest.requireActual<typeof ExpoUi>("./expo-ui").segmentedControl,
);
// WHY: Jest resolves the iOS file, whose SwiftUI picker has no stand-in here; the cross-platform control draws through
// the segmented-control stand-in above and calls `onChange` the same way.
jest.mock("../components/segmented-choice.ios", () => jest.requireActual("../components/segmented-choice.tsx"));

jest.mock("../components/form-header-actions", () => jest.requireActual("./form-header-actions"));
jest.mock("../components/header-button", () => jest.requireActual("./header-button"));
// WHY: the library's own stand-in, which reads zero insets where a test renders no safe-area provider.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);

jest.mock("expo-video", () => {
  const { View } = jest.requireActual<typeof ReactNative>("react-native");
  return {
    useVideoPlayer: () => ({ play: () => {}, addListener: () => ({ remove: () => {} }) }),
    VideoView: View,
  };
});

// WHY: TanStack keeps a finished mutation, and a query no screen reads, for its gcTime (5 minutes by default) behind a
// timer, and that timer kept Jest from exiting after any suite that saved something. Unref'd timers still fire, but
// no longer hold the process open. The provider reads the global timer functions on each call, so fake timers work.
timeoutManager.setTimeoutProvider({
  setTimeout: (callback, delay) => {
    const id = setTimeout(callback, delay);
    if (typeof id === "object") id.unref?.();
    return id;
  },
  clearTimeout: (id) => clearTimeout(id),
  setInterval: (callback, delay) => {
    const id = setInterval(callback, delay);
    if (typeof id === "object") id.unref?.();
    return id;
  },
  clearInterval: (id) => clearInterval(id),
});

// WHY: TanStack Form and Pacer each look for their devtools on first use, retrying on an interval (5 tries, up to 5
// seconds) that kept Jest from exiting. A bus that answers at once counts as connected, so no retry loop starts. It
// keeps only the connect listeners and drops every event, so the listeners Pacer adds per throttle do not pile up.
const connectListeners = new Set<EventListener>();
globalThis.__TANSTACK_EVENT_TARGET__ = {
  addEventListener: (type: string, listener: EventListener) => {
    if (type === "tanstack-connect-success") connectListeners.add(listener);
  },
  removeEventListener: (_type: string, listener: EventListener) => {
    connectListeners.delete(listener);
  },
  dispatchEvent: (event: Event) => {
    if (event.type === "tanstack-connect") for (const listener of connectListeners) listener(event);
    return true;
  },
} as EventTarget;

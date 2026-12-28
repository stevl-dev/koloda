import type { HostSignalSubscription } from "@koloda/assistant-react/engine";
import { AppState } from "react-native";

// WHY: Android sends no exit signal and may kill a backgrounded app without one, so leaving the foreground is the
// last moment to stop and save runs, or to save a half-typed card; the engine stays open for the app's return.
export const subscribeToBackground: HostSignalSubscription = (onSuspend) => {
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "background") onSuspend();
  });
  return () => subscription.remove();
};

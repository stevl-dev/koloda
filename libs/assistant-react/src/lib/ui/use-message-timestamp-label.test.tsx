import { langAtom } from "@koloda/core-react";
import { renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMessageTimestampLabel } from "./use-message-timestamp-label";

function labelAt(now: Date, timestamp: Date) {
  vi.useFakeTimers({ now });
  const store = createStore();
  store.set(langAtom, "en");
  const wrapper = ({ children }: PropsWithChildren) => <Provider store={store}>{children}</Provider>;
  return renderHook(() => useMessageTimestampLabel(timestamp), { wrapper }).result.current;
}

describe("useMessageTimestampLabel", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { name: "at midnight is today", timestamp: new Date(2026, 6, 1, 0, 0), isToday: true },
    { name: "a minute before midnight is not today", timestamp: new Date(2026, 5, 30, 23, 59), isToday: false },
  ])("a message sent $name", ({ timestamp, isToday }) => {
    const label = labelAt(new Date(2026, 6, 1, 0, 5), timestamp);

    expect(label.startsWith("ai.chat.message.timestamp.today ")).toBe(isToday);
  });
});

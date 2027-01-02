import type { GestureResponderEvent } from "react-native";
import { rememberPress, takeOpener } from "./opener";

const CONTROL = { name: "Back" };

describe("The control that opened a sheet", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([
    ["is the one pressed just before", 499, CONTROL],
    ["is not one pressed long before, as when the system's back opens the sheet", 500, null],
  ])("%s", (_case, elapsed, opener) => {
    rememberPress({ currentTarget: CONTROL } as unknown as GestureResponderEvent);
    jest.advanceTimersByTime(elapsed);

    expect(takeOpener()).toBe(opener);
  });

  it("opened only that one", () => {
    rememberPress({ currentTarget: CONTROL } as unknown as GestureResponderEvent);
    takeOpener();

    expect(takeOpener()).toBeNull();
  });
});

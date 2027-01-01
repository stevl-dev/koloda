import { lightThemeAtom, motionSettingAtom, schemeAtom } from "@koloda/core-react";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UI_PREFERENCES_STORAGE_KEY } from "./ui-preferences-cache";
import { wireUiPreferences } from "./wire-ui-preferences";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

type MediaListener = (event: MediaQueryListEvent) => void;

// A device whose color scheme and reduced-motion preference the test can flip while the app runs
function stubDevice(initial: { isDark: boolean; isReduced: boolean }) {
  const lists = new Map<string, { matches: boolean; listeners: Set<MediaListener> }>([
    [DARK_QUERY, { matches: initial.isDark, listeners: new Set() }],
    [REDUCED_QUERY, { matches: initial.isReduced, listeners: new Set() }],
  ]);
  window.matchMedia = ((query: string) => {
    const list = lists.get(query)!;
    return {
      get matches() {
        return list.matches;
      },
      media: query,
      addEventListener: (_type: string, listener: MediaListener) => list.listeners.add(listener),
      removeEventListener: (_type: string, listener: MediaListener) => list.listeners.delete(listener),
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  return (query: string, matches: boolean) => {
    const list = lists.get(query)!;
    list.matches = matches;
    for (const listener of list.listeners) listener({ matches } as MediaQueryListEvent);
  };
}

const root = document.documentElement;
const originalMatchMedia = window.matchMedia;

beforeEach(() => {
  localStorage.clear();
  root.className = "";
  root.removeAttribute("data-light-theme");
  root.removeAttribute("data-dark-theme");
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("wireUiPreferences", () => {
  it("follows the device live while the scheme is System", () => {
    const setDevice = stubDevice({ isDark: false, isReduced: false });
    wireUiPreferences(createStore());
    expect(root.classList.contains("dark")).toBe(false);

    setDevice(DARK_QUERY, true);
    expect(root.classList.contains("dark")).toBe(true);

    setDevice(DARK_QUERY, false);
    expect(root.classList.contains("dark")).toBe(false);
  });

  it.each([
    ["light", true, false],
    ["dark", false, true],
  ] as const)("keeps %s whatever the device says", (scheme, isDeviceDark, isDark) => {
    const setDevice = stubDevice({ isDark: isDeviceDark, isReduced: false });
    const store = createStore();
    wireUiPreferences(store);
    store.set(schemeAtom, scheme);
    expect(root.classList.contains("dark")).toBe(isDark);

    setDevice(DARK_QUERY, !isDeviceDark);
    expect(root.classList.contains("dark")).toBe(isDark);
  });

  it.each([
    ["on", false, true],
    ["on", true, true],
    ["off", false, false],
    ["off", true, false],
    ["system", false, true],
    ["system", true, false],
  ] as const)("with Motion %s and device reduced motion %s, plays motion: %s", (motion, isReduced, isMotionOn) => {
    stubDevice({ isDark: false, isReduced });
    const store = createStore();
    wireUiPreferences(store);
    store.set(motionSettingAtom, motion);

    expect(root.classList.contains("motion")).toBe(isMotionOn);
  });

  it("re-reads reduced motion when the device changes it under System", () => {
    const setDevice = stubDevice({ isDark: false, isReduced: false });
    wireUiPreferences(createStore());
    expect(root.classList.contains("motion")).toBe(true);

    setDevice(REDUCED_QUERY, true);
    expect(root.classList.contains("motion")).toBe(false);
  });

  it("starts from the cached scheme and motion before settings load", () => {
    stubDevice({ isDark: false, isReduced: false });
    localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify({ scheme: "dark", motion: "off" }));

    wireUiPreferences(createStore());

    expect(root.classList.contains("dark")).toBe(true);
    expect(root.classList.contains("motion")).toBe(false);
  });

  it("reads a cache that is not JSON as none", () => {
    stubDevice({ isDark: true, isReduced: false });
    localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, "{not json");

    wireUiPreferences(createStore());

    expect(root.classList.contains("dark")).toBe(true);
    expect(root.classList.contains("motion")).toBe(true);
  });

  it("reads a cache with a value this build does not know as none", () => {
    stubDevice({ isDark: false, isReduced: false });
    localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify({ scheme: "dark", lightTheme: "retired-theme" }));

    const store = createStore();
    wireUiPreferences(store);

    expect([store.get(schemeAtom), store.get(lightThemeAtom)]).toEqual(["system", "kolibri-light"]);
  });

  it("applies the default themes when nothing is cached", () => {
    stubDevice({ isDark: false, isReduced: false });

    wireUiPreferences(createStore());

    expect([root.dataset.lightTheme, root.dataset.darkTheme]).toEqual(["kolibri-light", "kolibri-dark"]);
  });

  it("writes all four values to the device cache when wired", () => {
    stubDevice({ isDark: false, isReduced: false });
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    wireUiPreferences(createStore());

    const writes = setItem.mock.calls
      .filter(([key]) => key === UI_PREFERENCES_STORAGE_KEY)
      .map(([, value]) => JSON.parse(value));
    expect(writes.length).toBeGreaterThan(0);
    for (const written of writes) {
      expect(written).toEqual({
        scheme: "system",
        lightTheme: "kolibri-light",
        darkTheme: "kolibri-dark",
        motion: "system",
      });
    }
  });
});

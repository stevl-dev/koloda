import { DEFAULT_INTERFACE_SETTINGS } from "@koloda/app";
import { darkThemeAtom, lightThemeAtom, motionSettingAtom, schemeAtom } from "@koloda/core-react";
import type { createStore } from "jotai";
import { readUiPreferencesCache, writeUiPreferencesCache } from "./ui-preferences-cache";

type Store = ReturnType<typeof createStore>;

export function wireUiPreferences(store: Store) {
  const cached = readUiPreferencesCache() ?? DEFAULT_INTERFACE_SETTINGS;
  store.set(schemeAtom, cached.scheme);
  store.set(lightThemeAtom, cached.lightTheme);
  store.set(darkThemeAtom, cached.darkTheme);
  store.set(motionSettingAtom, cached.motion);

  const prefersColorScheme = window.matchMedia("(prefers-color-scheme: dark)");

  function onPrefersColorSchemeChange(e: MediaQueryListEvent | MediaQueryList) {
    const current = store.get(schemeAtom);
    const value = e.matches ? (current === "light" ? "light" : "dark") : current === "dark" ? "dark" : "light";
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(value);
  }

  prefersColorScheme.addEventListener("change", onPrefersColorSchemeChange);

  store.sub(schemeAtom, () => {
    onPrefersColorSchemeChange(prefersColorScheme);
    persistCache(store);
  });

  function applyThemes() {
    document.documentElement.dataset.lightTheme = store.get(lightThemeAtom);
    document.documentElement.dataset.darkTheme = store.get(darkThemeAtom);
  }

  store.sub(lightThemeAtom, () => {
    applyThemes();
    persistCache(store);
  });

  store.sub(darkThemeAtom, () => {
    applyThemes();
    persistCache(store);
  });

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function onReducedMotionChange(e: MediaQueryListEvent | MediaQueryList) {
    const motionSetting = store.get(motionSettingAtom);
    const isOn = e.matches ? motionSetting === "on" : motionSetting !== "off";
    document.documentElement.classList[isOn ? "add" : "remove"]("motion");
  }

  prefersReducedMotion.addEventListener("change", onReducedMotionChange);

  store.sub(motionSettingAtom, () => {
    onReducedMotionChange(prefersReducedMotion);
    persistCache(store);
  });

  // WHY: the starting values are set before the subscriptions exist, and an atom already holding the default
  // would notify no subscriber anyway, so wiring applies them here.
  onPrefersColorSchemeChange(prefersColorScheme);
  applyThemes();
  onReducedMotionChange(prefersReducedMotion);
  persistCache(store);

  // WHY: theme-boot.js sets an inline surface color before CSS; drop it once tokens apply
  document.documentElement.style.removeProperty("background-color");
  document.documentElement.style.removeProperty("color-scheme");
}

function persistCache(store: Store) {
  const scheme = store.get(schemeAtom);
  const lightTheme = store.get(lightThemeAtom);
  const darkTheme = store.get(darkThemeAtom);
  const motion = store.get(motionSettingAtom);
  writeUiPreferencesCache({ scheme, lightTheme, darkTheme, motion });
}

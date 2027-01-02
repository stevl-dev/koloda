import { DEFAULT_INTERFACE_SETTINGS } from "@koloda/app";
import { darkThemeAtom, lightThemeAtom, schemeAtom } from "@koloda/core-react";
import type { CodeTokenKind } from "@koloda/srs";
import { DarkTheme, DefaultTheme } from "expo-router";
import type { Theme } from "expo-router";
import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { Appearance, useColorScheme } from "react-native";

export type AppColors = {
  background: string;
  surface: string;
  text: string;
  muted: string;
  link: string;
  danger: string;
  success: string;
  codeBackground: string;
  border: string;
  syntax: Record<CodeTokenKind, string>;
};

// INVARIANT: one palette per theme id in `LIGHT_THEMES` and `DARK_THEMES` (`@koloda/app`), drawn from the desktop
// theme's palette in `libs/ui/src/lib/styles/themes`.
export const LIGHT_PALETTES: Record<string, AppColors> = {
  "kolibri-light": {
    background: "#ebe9e6",
    surface: "#f7f5f2",
    text: "#272625",
    muted: "#4c4a48",
    link: "#0f72bb",
    danger: "#a31727",
    success: "#007908",
    codeBackground: "#e4e2e0",
    border: "#d7d5d2",
    syntax: {
      attr: "#855900",
      "code-inline": "#007908",
      command: "#b34f2a",
      comment: "#736f6b",
      deleted: "#a31727",
      function: "#b34f2a",
      heading: "#6759b2",
      inserted: "#007908",
      keyword: "#6759b2",
      link: "#0f72bb",
      literal: "#a12e7b",
      meta: "#855900",
      number: "#a12e7b",
      operator: "#4c4a48",
      property: "#0f72bb",
      selector: "#6759b2",
      string: "#007908",
      tag: "#6759b2",
      type: "#00736e",
      variable: "#272625",
    },
  },
  "github-light": {
    background: "#f6f8fa",
    surface: "#ffffff",
    text: "#1f2328",
    muted: "#59636e",
    link: "#0969da",
    danger: "#cf222e",
    success: "#1a7f37",
    codeBackground: "#eff2f5",
    border: "#d1d9e0",
    syntax: {
      attr: "#0550ae",
      "code-inline": "#953800",
      command: "#8250df",
      comment: "#6e7781",
      deleted: "#cf222e",
      function: "#8250df",
      heading: "#0550ae",
      inserted: "#1a7f37",
      keyword: "#cf222e",
      link: "#0969da",
      literal: "#0550ae",
      meta: "#57606a",
      number: "#0550ae",
      operator: "#8250df",
      property: "#0550ae",
      selector: "#116329",
      string: "#0a7f64",
      tag: "#116329",
      type: "#953800",
      variable: "#953800",
    },
  },
  "atom-one-light": {
    background: "#f0f0f1",
    surface: "#fafafa",
    text: "#383a42",
    muted: "#696c77",
    link: "#4078f2",
    danger: "#ca1243",
    success: "#50a14f",
    codeBackground: "#e8e8e9",
    border: "#dbdbdc",
    syntax: {
      attr: "#986801",
      "code-inline": "#c18401",
      command: "#4078f2",
      comment: "#a0a1a7",
      deleted: "#e45649",
      function: "#4078f2",
      heading: "#4078f2",
      inserted: "#50a14f",
      keyword: "#a626a4",
      link: "#0184bc",
      literal: "#986801",
      meta: "#a0a1a7",
      number: "#986801",
      operator: "#0184bc",
      property: "#e45649",
      selector: "#50a14f",
      string: "#50a14f",
      tag: "#e45649",
      type: "#c18401",
      variable: "#c18401",
    },
  },
};

export const DARK_PALETTES: Record<string, AppColors> = {
  "kolibri-dark": {
    background: "#11100e",
    // WHY: lighter than the theme's `--color-bg`, as in GitHub Dark below, so settings groups stand apart.
    surface: "#181715",
    text: "#d5d4d2",
    muted: "#a6a4a2",
    link: "#5da4e5",
    danger: "#dc5d5d",
    success: "#6db272",
    codeBackground: "#201f1d",
    border: "#2e2d2b",
    syntax: {
      attr: "#d1ab6a",
      "code-inline": "#6db272",
      command: "#eb9070",
      comment: "#83807b",
      deleted: "#dc5d5d",
      function: "#eb9070",
      heading: "#a19bdc",
      inserted: "#6db272",
      keyword: "#a19bdc",
      link: "#5da4e5",
      literal: "#bfc572",
      meta: "#d1ab6a",
      number: "#bfc572",
      operator: "#a6a4a2",
      property: "#5da4e5",
      selector: "#a19bdc",
      string: "#6db272",
      tag: "#a19bdc",
      type: "#6ab4b2",
      variable: "#d5d4d2",
    },
  },
  "github-dark": {
    background: "#0d1117",
    // WHY: lighter than the theme's `--color-bg`, which the light palettes and Atom One Dark use. Settings groups have no border here,
    // and `#0d1117` on the darker background it needs would leave them almost invisible.
    surface: "#151b23",
    text: "#f0f6fc",
    muted: "#9198a1",
    link: "#4493f8",
    danger: "#f85149",
    success: "#3fb950",
    codeBackground: "#262c36",
    border: "#3d444d",
    syntax: {
      attr: "#79c0ff",
      "code-inline": "#ffa657",
      command: "#d2a8ff",
      comment: "#8b949e",
      deleted: "#ff7b72",
      function: "#d2a8ff",
      heading: "#79c0ff",
      inserted: "#7ee787",
      keyword: "#ff7b72",
      link: "#58a6ff",
      literal: "#79c0ff",
      meta: "#8b949e",
      number: "#79c0ff",
      operator: "#d2a8ff",
      property: "#79c0ff",
      selector: "#7ee787",
      string: "#a5d6ff",
      tag: "#7ee787",
      type: "#ffa657",
      variable: "#ffa657",
    },
  },
  "atom-one-dark": {
    background: "#21252b",
    surface: "#282c34",
    text: "#abb2bf",
    muted: "#828997",
    link: "#61afef",
    danger: "#e06c75",
    success: "#98c379",
    codeBackground: "#2f333b",
    border: "#3a3f47",
    syntax: {
      attr: "#d19a66",
      "code-inline": "#e5c07b",
      command: "#61afef",
      comment: "#5c6370",
      deleted: "#e06c75",
      function: "#61afef",
      heading: "#61afef",
      inserted: "#98c379",
      keyword: "#c678dd",
      link: "#56b6c2",
      literal: "#d19a66",
      meta: "#5c6370",
      number: "#d19a66",
      operator: "#56b6c2",
      property: "#e06c75",
      selector: "#98c379",
      string: "#98c379",
      tag: "#e06c75",
      type: "#e5c07b",
      variable: "#e5c07b",
    },
  },
};

export function useIsDark(): boolean {
  const scheme = useAtomValue(schemeAtom);
  const system = useColorScheme();
  return scheme === "dark" || (scheme !== "light" && system === "dark");
}

/** The id of the theme on the active side of the scheme; one this version does not know falls back to the default. */
export function useThemeId(): string {
  const isDark = useIsDark();
  const lightTheme = useAtomValue(lightThemeAtom);
  const darkTheme = useAtomValue(darkThemeAtom);
  if (isDark) return darkTheme in DARK_PALETTES ? darkTheme : DEFAULT_INTERFACE_SETTINGS.darkTheme;
  return lightTheme in LIGHT_PALETTES ? lightTheme : DEFAULT_INTERFACE_SETTINGS.lightTheme;
}

// INVARIANT: every screen takes its colors from here or from `part-colors.ts`, none hard-codes one, so each follows the
// color scheme setting.
export function useAppColors(): AppColors {
  const id = useThemeId();
  return (DARK_PALETTES[id] ?? LIGHT_PALETTES[id])!;
}

// WHY: native views the app does not draw, such as the keyboard and alerts, follow the scheme only through this
// override; "auto" hands them back to the device.
export function useApplyColorScheme(): void {
  const scheme = useAtomValue(schemeAtom);
  useEffect(() => {
    Appearance.setColorScheme(scheme === "light" || scheme === "dark" ? scheme : "auto");
  }, [scheme]);
}

export function useNavigationTheme(): Theme {
  const isDark = useIsDark();
  const colors = useAppColors();
  const base = isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.link,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };
}

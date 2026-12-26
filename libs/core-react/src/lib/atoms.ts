import type { AiProvider } from "@koloda/ai";
import { DEFAULT_INTERFACE_SETTINGS } from "@koloda/app";
import { atom } from "jotai";
import type { JSX } from "react";

export const schemeAtom = atom(DEFAULT_INTERFACE_SETTINGS.scheme);
export const lightThemeAtom = atom(DEFAULT_INTERFACE_SETTINGS.lightTheme);
export const darkThemeAtom = atom(DEFAULT_INTERFACE_SETTINGS.darkTheme);
export const dateFormatAtom = atom(DEFAULT_INTERFACE_SETTINGS.dateFormat);
export const timeFormatAtom = atom(DEFAULT_INTERFACE_SETTINGS.timeFormat);
export const langAtom = atom("");
export const motionSettingAtom = atom(DEFAULT_INTERFACE_SETTINGS.motion);
export const defaultAlgorithmAtom = atom("");
export const defaultTemplateAtom = atom("");
export const aiProvidersAtom = atom<AiProvider[]>([]);
// WHY: the component is wrapped in an object because `store.set` calls a bare function value as an updater.
export const appEntryAtom = atom<{ component: (() => JSX.Element) | null }>({ component: null });

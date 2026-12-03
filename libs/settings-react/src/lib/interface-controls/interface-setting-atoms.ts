import type { InterfaceSettings } from "@koloda/app";
import {
  darkThemeAtom,
  dateFormatAtom,
  langAtom,
  lightThemeAtom,
  motionSettingAtom,
  schemeAtom,
  timeFormatAtom,
} from "@koloda/core-react";
import type { createStore, PrimitiveAtom } from "jotai";

export type InterfaceField = keyof InterfaceSettings;
export type InterfaceValues = Required<InterfaceSettings>;

/** The atom that carries each interface setting to the open app; a saved row reaches the UI only through these. */
export const INTERFACE_SETTING_ATOMS: { [F in InterfaceField]: PrimitiveAtom<InterfaceValues[F]> } = {
  language: langAtom,
  scheme: schemeAtom,
  lightTheme: lightThemeAtom,
  darkTheme: darkThemeAtom,
  motion: motionSettingAtom,
  dateFormat: dateFormatAtom,
  timeFormat: timeFormatAtom,
};

export function setInterfaceSettingAtom<F extends InterfaceField>(
  store: ReturnType<typeof createStore>,
  field: F,
  value: InterfaceValues[F],
): void {
  store.set(INTERFACE_SETTING_ATOMS[field], value);
}

export function setInterfaceSettingAtoms(
  store: ReturnType<typeof createStore>,
  values: Partial<InterfaceValues>,
): void {
  for (const [field, value] of Object.entries(values) as Array<[InterfaceField, InterfaceValues[InterfaceField]]>) {
    setInterfaceSettingAtom(store, field, value);
  }
}

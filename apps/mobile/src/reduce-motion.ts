import { motionSettingAtom } from "@koloda/core-react";
import { useAtomValue } from "jotai";
import { ReduceMotion } from "react-native-reanimated";

/** The motion setting for the movement the app adds itself (INTERFACE-SETTINGS.md §Mobile App). */
export function useReduceMotion(): ReduceMotion {
  const motion = useAtomValue(motionSettingAtom);
  if (motion === "on") return ReduceMotion.Never;
  if (motion === "off") return ReduceMotion.Always;
  return ReduceMotion.System;
}

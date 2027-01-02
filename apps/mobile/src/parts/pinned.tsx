import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useAppColors } from "../colors";

export type PinnedProps = {
  children: ReactNode;
};

/** Holds a screen's main button at its bottom, above the tab bar. */
export function Pinned({ children }: PinnedProps) {
  const { background } = useAppColors();
  return <View style={[styles.pinned, { backgroundColor: background }]}>{children}</View>;
}

const styles = StyleSheet.create({
  pinned: { paddingTop: 12, paddingBottom: 16, paddingHorizontal: 16 },
});

import { StyleSheet } from "react-native";
import { Select } from "../parts/select";
import type { MenuPickerProps } from "./menu-picker";

export function MenuPicker(props: MenuPickerProps) {
  return <Select {...props} style={styles.inRow} />;
}

const styles = StyleSheet.create({
  // WHY: one width for every select beside a label, so those of one group line up.
  inRow: { width: 176, minHeight: 48, flexShrink: 1 },
});

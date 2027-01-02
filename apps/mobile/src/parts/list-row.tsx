import { Pressable, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Icon } from "./icon";
import type { IconName } from "./icon";

export type ListRowProps = {
  title: string;
  icon?: IconName;
  /** A word at the right, such as a state. */
  value?: string;
  isValueDanger?: boolean;
  onPress: () => void;
};

/** A row that opens a screen, in a list that runs from edge to edge. */
export function ListRow({ title, icon, value, isValueDanger = false, onPress }: ListRowProps) {
  const { danger, muted, text } = useAppColors();
  const { hairline, popoverOn } = usePartColors();

  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: hairline }, pressed && { backgroundColor: popoverOn }]}
    >
      {icon && <Icon name={icon} color={muted} />}
      <Text style={[styles.title, { color: text }]}>{title}</Text>
      {value && <Text style={[styles.value, { color: isValueDanger ? danger : muted }]}>{value}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { flex: 1, fontSize: 16, lineHeight: 24, fontWeight: "600" },
  value: { flexShrink: 1, fontSize: 16, lineHeight: 24, textAlign: "right" },
});

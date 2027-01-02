import { StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { Select } from "../parts/select";
import type { ChoiceGroupProps } from "./choice-group";

export function ChoiceGroup(props: ChoiceGroupProps) {
  const { muted } = useAppColors();

  return (
    <View style={styles.group}>
      {/* WHY: the select names itself to a screen reader. */}
      <Text importantForAccessibility="no" style={[styles.label, { color: muted }]}>
        {props.label}
      </Text>
      <Select {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
});

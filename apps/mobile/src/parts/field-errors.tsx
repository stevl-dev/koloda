import { StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { Icon } from "./icon";

export type FieldErrorsProps = {
  errors?: readonly string[];
};

export function FieldErrors({ errors = [] }: FieldErrorsProps) {
  const { danger } = useAppColors();

  return errors.map((error) => (
    <View key={error} style={styles.error}>
      <Icon name="part_error" size={18} color={danger} />
      <Text accessibilityRole="alert" style={[styles.text, { color: danger }]}>
        {error}
      </Text>
    </View>
  ));
}

const styles = StyleSheet.create({
  error: { flexDirection: "row", gap: 6 },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
});

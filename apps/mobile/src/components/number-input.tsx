import { StyleSheet, Text, TextInput, View } from "react-native";
import type { StyleProp, TextStyle } from "react-native";
import { useAppColors } from "../colors";

export type NumberFieldProps = {
  label: string;
  max?: number;
  isEditable?: boolean;
  value: number;
  minDigits?: number;
  onChange: (value: number) => void;
  style?: StyleProp<TextStyle>;
};

export function NumberField({
  label,
  max,
  isEditable = true,
  value,
  minDigits = 1,
  onChange,
  style,
}: NumberFieldProps) {
  const colors = useAppColors();

  return (
    <TextInput
      accessibilityLabel={label}
      keyboardType="number-pad"
      selectTextOnFocus
      editable={isEditable}
      value={`${value}`.padStart(minDigits, "0")}
      // WHY: a cleared field parses to NaN and keeps the last number, as desktop's number field does; the
      // number pad lets a pasted sign through, so the value is held to its range here.
      onChangeText={(text) => {
        const next = Number.parseInt(text, 10);
        if (!Number.isNaN(next)) onChange(Math.max(0, max === undefined ? next : Math.min(next, max)));
      }}
      style={[{ color: isEditable ? colors.text : colors.muted }, style]}
    />
  );
}

export type NumberInputProps = Omit<NumberFieldProps, "style" | "minDigits">;

export function NumberInput({ label, ...props }: NumberInputProps) {
  const colors = useAppColors();

  return (
    <View style={styles.field}>
      <Text style={{ color: colors.muted }}>{label}</Text>
      <NumberField
        label={label}
        {...props}
        style={[styles.input, { borderColor: colors.border, backgroundColor: colors.surface }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  input: { minHeight: 44, minWidth: 88, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17 },
});

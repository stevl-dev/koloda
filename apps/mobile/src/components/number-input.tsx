import { TextInput } from "react-native";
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

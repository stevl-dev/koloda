import { TextInput } from "react-native";
import type { StyleProp, TextStyle } from "react-native";
import { useAppColors } from "../colors";
import { numberFieldValue } from "./number-field-value";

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
      onChangeText={(text) => {
        const next = numberFieldValue(text, max);
        if (next !== null) onChange(next);
      }}
      style={[{ color: isEditable ? colors.text : colors.muted }, style]}
    />
  );
}

import { useState } from "react";
import { StyleSheet, TextInput } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { numberFieldValue } from "./number-field-value";
import type { NumberFieldProps } from "./number-input";

// WHY: `style` is the iPhone row's; Android's box has one look.
export function NumberField({ label, max, isEditable = true, value, minDigits = 1, onChange }: NumberFieldProps) {
  const { link, muted, text } = useAppColors();
  const { box, edge } = usePartColors();
  const [isFocused, setIsFocused] = useState(false);

  return (
    <TextInput
      accessibilityLabel={label}
      keyboardType="number-pad"
      selectTextOnFocus
      editable={isEditable}
      value={`${value}`.padStart(minDigits, "0")}
      onChangeText={(typed) => {
        const next = numberFieldValue(typed, max);
        if (next !== null) onChange(next);
      }}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      style={[
        styles.box,
        { color: isEditable ? text : muted, backgroundColor: box, borderColor: isFocused ? link : edge },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  box: {
    minWidth: 72,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 0,
    borderWidth: 2,
    borderRadius: 12,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "right",
  },
});

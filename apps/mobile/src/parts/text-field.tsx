import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { FieldErrors } from "./field-errors";

export type TextFieldProps = {
  label: string;
  value: string;
  autoFocus?: boolean;
  errors?: readonly string[];
  onChange: (value: string) => void;
};

export function TextField({ label, value, autoFocus = false, errors = [], onChange }: TextFieldProps) {
  const { danger, link, muted, surface, text } = useAppColors();
  const { edge } = usePartColors();
  const [isFocused, setIsFocused] = useState(false);
  const borderColor = errors.length > 0 ? danger : isFocused ? link : edge;

  return (
    <View style={styles.field}>
      {/* WHY: the box names itself to a screen reader. */}
      <Text importantForAccessibility="no" style={[styles.label, { color: muted }]}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        autoFocus={autoFocus}
        value={value}
        onChangeText={onChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={[styles.box, { color: text, backgroundColor: surface, borderColor }]}
      />
      <FieldErrors errors={errors} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  box: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 2, borderRadius: 12, fontSize: 16 },
});

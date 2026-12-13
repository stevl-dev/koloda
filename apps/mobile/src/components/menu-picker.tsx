import { Host, Picker } from "@expo/ui";
import { StyleSheet } from "react-native";

export type MenuPickerProps = {
  label: string;
  choices: readonly { value: string; label: string }[];
  value: string;
  isDisabled?: boolean;
  onChange: (value: string) => void;
};

export function MenuPicker({ label, choices, value, isDisabled = false, onChange }: MenuPickerProps) {
  return (
    <Host matchContents style={styles.host}>
      <Picker
        appearance="menu"
        accessibilityLabel={label}
        selectedValue={value}
        enabled={!isDisabled}
        onValueChange={(next: string) => {
          if (next !== value) onChange(next);
        }}
      >
        {choices.map((choice) => (
          <Picker.Item key={choice.value} label={choice.label} value={choice.value} />
        ))}
      </Picker>
    </Host>
  );
}

const styles = StyleSheet.create({
  // WORKAROUND: SwiftUI's menu picker pads its button inside the host, which left the value about 12 points short of
  // the row's edge; this pulls the value and its chevron out to the row's padding.
  host: { marginRight: -12 },
});

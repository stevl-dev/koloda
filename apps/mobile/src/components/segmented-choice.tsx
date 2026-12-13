import SegmentedControl from "@expo/ui/community/segmented-control";
import { StyleSheet } from "react-native";

export type SegmentedChoiceProps = {
  label: string;
  choices: readonly { value: string; label: string }[];
  value: string;
  isDisabled?: boolean;
  onChange: (value: string) => void;
};

export function SegmentedChoice({ label, choices, value, isDisabled = false, onChange }: SegmentedChoiceProps) {
  return (
    <SegmentedControl
      accessibilityLabel={label}
      values={choices.map((choice) => choice.label)}
      selectedIndex={choices.findIndex((choice) => choice.value === value)}
      enabled={!isDisabled}
      style={styles.control}
      onChange={({ nativeEvent }) => {
        const next = choices[nativeEvent.selectedSegmentIndex]!.value;
        if (next !== value) onChange(next);
      }}
    />
  );
}

const styles = StyleSheet.create({
  control: { flexGrow: 1 },
});

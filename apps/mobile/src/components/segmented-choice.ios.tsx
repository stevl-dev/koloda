import { Host, Picker, Text } from "@expo/ui/swift-ui";
import { accessibilityLabel, controlSize, disabled, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { StyleSheet } from "react-native";
import type { SegmentedChoiceProps } from "./segmented-choice";

// WHY: the cross-platform segmented control takes no modifiers, and the regular size looked small beside the 44-point
// rows around it; SwiftUI's own picker takes `controlSize`.
export function SegmentedChoice({ label, choices, value, isDisabled = false, onChange }: SegmentedChoiceProps) {
  const modifiers = [pickerStyle("segmented"), controlSize("large"), accessibilityLabel(label)];
  if (isDisabled) modifiers.push(disabled(true));

  return (
    <Host matchContents={{ vertical: true }} style={styles.control}>
      <Picker
        label=""
        selection={choices.findIndex((choice) => choice.value === value)}
        onSelectionChange={(index: number) => {
          const next = choices[index]!.value;
          if (next !== value) onChange(next);
        }}
        modifiers={modifiers}
      >
        {choices.map((choice, index) => (
          <Text key={choice.value} modifiers={[tag(index)]}>
            {choice.label}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}

const styles = StyleSheet.create({
  control: { flexGrow: 1 },
});

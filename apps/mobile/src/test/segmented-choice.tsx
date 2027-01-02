import type { SegmentedChoiceProps } from "../components/segmented-choice";
import { Options } from "./expo-ui";

// Stand-in for iPhone's segmented control, whose SwiftUI picker Jest does not have.
export function SegmentedChoice({ label, choices, value, isDisabled = false, onChange }: SegmentedChoiceProps) {
  return (
    <Options
      label={label}
      options={choices}
      selected={value}
      isDisabled={isDisabled}
      onSelect={(index) => onChange(choices[index]!.value)}
    />
  );
}

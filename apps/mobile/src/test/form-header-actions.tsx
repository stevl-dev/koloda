import { Pressable, Text } from "react-native";
import type { FormHeaderActionsProps } from "../components/form-header-actions";

// Stand-in for the header's Save button and leave guard, which need the stack navigator that tests lack. It draws Save
// as a plain button with the same enabled state; leaving is tested by unmounting.
export function FormHeaderActions({ saveLabel, isDirty, isSubmitting, onSave }: FormHeaderActionsProps) {
  return (
    <Pressable accessibilityRole="button" disabled={!isDirty || isSubmitting} onPress={onSave}>
      <Text>{saveLabel}</Text>
    </Pressable>
  );
}

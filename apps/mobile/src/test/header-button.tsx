import { Pressable, Text } from "react-native";
import type { HeaderButtonProps } from "../components/header-button";

// Stand-in for the navigation bar's button, which needs the stack navigator that tests lack. It draws the button as a
// plain one with the same enabled state.
export function HeaderButton({ label, isDisabled = false, onPress }: HeaderButtonProps) {
  return (
    <Pressable accessibilityRole="button" disabled={isDisabled} onPress={onPress}>
      <Text>{label}</Text>
    </Pressable>
  );
}

import { Stack } from "expo-router";
import { Button } from "../parts/button";
import type { HeaderButtonProps } from "./header-button";

// INVARIANT: render from a screen inside a stack, and once per screen; it takes the header's right side.
export function HeaderButton({ label, isDisabled, onPress }: HeaderButtonProps) {
  return (
    <Stack.Screen
      options={{
        headerRight: () => <Button label={label} kind="main" size="header" isDisabled={isDisabled} onPress={onPress} />,
      }}
    />
  );
}

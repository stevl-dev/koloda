import { Stack } from "expo-router";
import { useAppColors } from "../colors";

export type HeaderButtonProps = {
  label: string;
  isDisabled?: boolean;
  onPress: () => void;
};

// WHY: iOS screens confirm from the navigation bar's trailing button, not from a button under the form.
// INVARIANT: render from a screen inside a stack; the toolbar needs the navigator.
export function HeaderButton({ label, isDisabled = false, onPress }: HeaderButtonProps) {
  const colors = useAppColors();

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button tintColor={colors.link} disabled={isDisabled} onPress={onPress}>
        {label}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

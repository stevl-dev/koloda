import { Stack } from "expo-router";
import { Platform, Pressable, StyleSheet, Text } from "react-native";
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

  // WORKAROUND: on Android, `Stack.Toolbar.Button` draws only an image icon and renders nothing for a text label, so
  // the label is drawn in a toolbar view instead.
  if (Platform.OS === "android") {
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isDisabled }}
            disabled={isDisabled}
            onPress={onPress}
            style={styles.android}
          >
            <Text style={[styles.androidLabel, { color: isDisabled ? colors.muted : colors.link }]}>{label}</Text>
          </Pressable>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
    );
  }

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button tintColor={colors.link} disabled={isDisabled} onPress={onPress}>
        {label}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

const styles = StyleSheet.create({
  android: { paddingHorizontal: 12, paddingVertical: 8 },
  androidLabel: { fontSize: 16, fontWeight: "500" },
});

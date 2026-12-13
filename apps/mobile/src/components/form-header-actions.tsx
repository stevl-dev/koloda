import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack, usePreventRemove } from "expo-router";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import { useAppColors, useIsDark } from "../colors";

export type FormHeaderActionsProps = {
  saveLabel: string;
  isDirty: boolean;
  isSubmitting: boolean;
  onSave: () => void;
};

// WHY: iOS edit screens save from the navigation bar and ask before leaving with unsaved edits, in place of a
// Discard button; the back button, the back gesture and the header's back control all remove the screen, so one
// guard on removal covers each of them.
// INVARIANT: render from a screen inside a stack; the toolbar and the guard need the navigator.
export function FormHeaderActions({ saveLabel, isDirty, isSubmitting, onSave }: FormHeaderActionsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const isDark = useIsDark();

  usePreventRemove(isDirty, ({ repeat }) => {
    const message = _(msg`mobile.form.leave.message`);
    const discardLabel = _(msg`mobile.form.leave.discard`);
    const keepLabel = _(msg`mobile.form.leave.keep`);
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          message,
          options: [discardLabel, keepLabel],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
          // WHY: the sheet follows the device's appearance, not the app's color scheme setting, unless told.
          userInterfaceStyle: isDark ? "dark" : "light",
        },
        (index) => {
          if (index === 0) repeat();
        },
      );
      return;
    }
    Alert.alert(message, undefined, [
      { text: keepLabel, style: "cancel" },
      { text: discardLabel, style: "destructive", onPress: repeat },
    ]);
  });

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button tintColor={colors.link} disabled={!isDirty || isSubmitting} onPress={onSave}>
        {saveLabel}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

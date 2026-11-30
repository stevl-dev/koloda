import { useUndoSettingsChange } from "@koloda/assistant-react/engine";
import type { RunToolCall } from "@koloda/assistant-react/engine";
import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";

export type SettingsChangeUndoProps = {
  runId: string;
  call: RunToolCall;
};

export function SettingsChangeUndo({ runId, call }: SettingsChangeUndoProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { changes, isUndone, isPending, error, undo } = useUndoSettingsChange(runId, call);

  if (changes === null) return null;
  if (isUndone) return <Text style={{ color: colors.muted }}>{_(msg`mobile.assistant.settings-change.undone`)}</Text>;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isPending }}
        disabled={isPending}
        onPress={() => void undo()}
        style={styles.button}
      >
        <Text style={{ color: isPending ? colors.muted : colors.link }}>
          {_(msg`mobile.assistant.settings-change.undo`)}
        </Text>
      </Pressable>
      {error != null && (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {formatAppError(error, _, ERROR_MESSAGES["db.update"]).message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // WHY: the button stays tall enough to tap.
  button: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});

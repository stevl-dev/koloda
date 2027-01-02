import { formatAppError } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { useQuestion } from "./question";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export function LeaveSpace() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const ask = useQuestion();
  const queryClient = useQueryClient();
  const { sync } = useMobileQueries();
  const { mutate, error, isPending } = useMutation(sync.detachMutation());

  const handleLeave = () => {
    mutate(undefined, {
      onSuccess: (status) => {
        // WHY: the list marked this device as its own; after a later join it is another device of that space.
        queryClient.removeQueries({ queryKey: queryKeys.sync.devices() });
        queryClient.setQueryData(queryKeys.sync.status(), status);
      },
    });
  };

  const confirmLeave = () =>
    ask({
      title: _(msg`mobile.sync.leave`),
      message: _(msg`mobile.sync.leave.message`),
      cancelLabel: _(msg`mobile.sync.cancel`),
      confirmLabel: _(msg`mobile.sync.leave.confirm`),
      onConfirm: handleLeave,
    });

  return (
    <SettingsSection
      footer={
        error && (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
            {formatAppError(error, _).message}
          </Text>
        )
      }
    >
      <SettingsLinkRow
        label={_(msg`mobile.sync.leave`)}
        isAction
        isDestructive
        isDisabled={isPending}
        onPress={confirmLeave}
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 13 },
});

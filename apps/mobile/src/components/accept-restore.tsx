import { formatAppError } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export function AcceptRestore() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { sync } = useMobileQueries();
  const { mutate, error, isPending } = useMutation(sync.acceptRestoreMutation());

  const handleAccept = () => {
    mutate(undefined, {
      onSuccess: (status) => {
        // WHY: accepting deletes this device's synced rows inside the call, which sends no change event per kind.
        void queryClient.invalidateQueries();
        queryClient.setQueryData(queryKeys.sync.status(), status);
      },
    });
  };

  const confirmAccept = () =>
    Alert.alert(
      _(msg`mobile.sync.restore.message`),
      undefined,
      [
        { text: _(msg`mobile.sync.cancel`), style: "cancel" },
        { text: _(msg`mobile.sync.restore.confirm`), style: "destructive", onPress: handleAccept },
      ],
      { cancelable: true },
    );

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
        label={_(msg`mobile.sync.restore.continue`)}
        isAction
        isDisabled={isPending}
        onPress={confirmAccept}
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 13 },
});

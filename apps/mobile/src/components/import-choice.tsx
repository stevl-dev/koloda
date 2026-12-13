import { formatAppError } from "@koloda/app";
import type { ImportMode } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { isCopyJoin, syncKnownIdsAtom } from "@koloda/settings-react/sync-status";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { Alert, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { LeaveSpace } from "./leave-space";
import { SettingsLinkRow, SettingsSection, SettingsTextRow } from "./settings-section";

// INVARIANT: a used database that joined syncs nothing until the user picks Add or Replace, or leaves instead
// (SYNC.md §Add or Replace).
export function ImportChoice() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { sync } = useMobileQueries();
  const [knownIds, setKnownIds] = useAtom(syncKnownIdsAtom);
  const { mutate, error, isPending } = useMutation(sync.importMutation());
  const isCopy = isCopyJoin(knownIds);

  const handleImport = (mode: ImportMode) => {
    mutate(mode, {
      onSuccess: (status) => {
        setKnownIds(null);
        // WHY: Add remints ids and Replace deletes rows inside this call, which sends no change event per kind.
        void queryClient.invalidateQueries();
        queryClient.setQueryData(queryKeys.sync.status(), status);
      },
    });
  };

  const confirmReplace = () =>
    Alert.alert(
      _(msg`mobile.sync.import.replace.message`),
      undefined,
      [
        { text: _(msg`mobile.sync.back`), style: "cancel" },
        {
          text: _(msg`mobile.sync.import.replace.confirm`),
          style: "destructive",
          onPress: () => handleImport("replace"),
        },
      ],
      { cancelable: true },
    );

  return (
    <>
      <SettingsSection
        footer={
          error && (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
              {formatAppError(error, _).message}
            </Text>
          )
        }
      >
        <SettingsTextRow text={isCopy ? _(msg`mobile.sync.import.copy`) : _(msg`mobile.sync.import.message`)} />
        <SettingsLinkRow
          label={_(msg`mobile.sync.import.add`)}
          isAction
          isDisabled={isPending}
          onPress={() => handleImport("add")}
        />
        <SettingsLinkRow
          label={isCopy ? _(msg`mobile.sync.import.replace.recommended`) : _(msg`mobile.sync.import.replace`)}
          isAction
          isDisabled={isPending}
          onPress={confirmReplace}
        />
      </SettingsSection>
      <LeaveSpace />
    </>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 13 },
});

import { formatAppError } from "@koloda/app";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import {
  hasLeftSpace,
  isUnknownDevice,
  SYNC_STATE_LABELS,
  useSyncProblems,
  useSyncStatusLines,
  useSyncStopMessage,
} from "@koloda/settings-react/sync-status";
import { skipToken, useQuery } from "@tanstack/react-query";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { SYNC_START_KEY } from "../host/start-sync";
import { AcceptRestore } from "./accept-restore";
import { ImportChoice } from "./import-choice";
import { InviteDevice } from "./invite-device";
import { JoinSpace } from "./join-space";
import { LeaveSpace } from "./leave-space";
import { SettingsLinkRow, SettingsRow, SettingsSection } from "./settings-section";
import { SyncDevices } from "./sync-devices";

export function SyncPanel() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { sync } = useMobileQueries();
  // WHY: observes the start `Boot` runs; it never fetches here.
  const start = useQuery({ queryKey: SYNC_START_KEY, queryFn: skipToken });
  const status = useQuery({ ...sync.getStatusQuery(), enabled: start.isSuccess });
  const statusLines = useSyncStatusLines();
  const problems = useSyncProblems();
  const stopMessage = useSyncStopMessage();

  const notice = (text: string, color: string) => <Text style={[styles.notice, { color }]}>{text}</Text>;

  if (start.error) {
    const { message } = formatAppError(start.error, _);
    return notice(_(msg`mobile.sync.start-failed ${message}`), colors.danger);
  }
  if (!status.data) return null;
  const { state } = status.data;
  if (state.type === "notEnrolled") return <JoinSpace />;
  if (state.type === "importPending") return <ImportChoice />;

  const stop = stopMessage(status.data);
  if (hasLeftSpace(status.data)) {
    return (
      <>
        {stop && notice(stop, colors.text)}
        <JoinSpace />
      </>
    );
  }
  if (isUnknownDevice(status.data)) {
    return (
      <>
        {stop && notice(stop, colors.danger)}
        <LeaveSpace />
      </>
    );
  }

  // WHY: the engine's text is a developer's English diagnostic, shown under the message as details, as on desktop.
  const stopDetails = state.type === "stopped" && state.stop.reason === "error" ? state.stop.message : null;
  const { downloadLeft, lastSync, pending, heldForSpace, heldForApp, uploads, fetches } = statusLines(status.data);
  const { hold, overQuota, pushWaits } = problems(status.data);
  const plain = [styles.line, { color: colors.text }];
  const muted = [styles.line, { color: colors.muted }];
  return (
    <>
      <SettingsSection>
        <SettingsRow
          label={_(SYNC_STATE_LABELS[state.type])}
          below={
            <View style={styles.lines}>
              {stop && <Text style={[styles.line, { color: colors.danger }]}>{stop}</Text>}
              {stopDetails && <Text style={muted}>{stopDetails}</Text>}
              {hold && <Text style={plain}>{hold.message}</Text>}
              {hold?.drop && (
                <>
                  <Text selectable style={[plain, styles.command]}>
                    {hold.drop.command}
                  </Text>
                  <Text style={muted}>{hold.drop.hint}</Text>
                </>
              )}
              {overQuota && <Text style={plain}>{overQuota}</Text>}
              {pushWaits && <Text style={plain}>{pushWaits}</Text>}
              {downloadLeft && <Text style={plain}>{downloadLeft}</Text>}
              <Text style={muted}>{lastSync}</Text>
              {pending && <Text style={muted}>{pending}</Text>}
              {heldForSpace && <Text style={muted}>{heldForSpace}</Text>}
              {heldForApp && <Text style={muted}>{heldForApp}</Text>}
              {uploads && <Text style={muted}>{uploads}</Text>}
              {fetches && <Text style={muted}>{fetches}</Text>}
            </View>
          }
        >
          {null}
        </SettingsRow>
        <SettingsLinkRow label={_(msg`mobile.sync.sync-now`)} isAction onPress={() => void sync.nudge()} />
      </SettingsSection>
      {state.type === "stopped" && state.stop.reason === "authoritativeRestore" && <AcceptRestore />}
      <InviteDevice />
      <SyncDevices />
      <LeaveSpace />
    </>
  );
}

const styles = StyleSheet.create({
  notice: { fontSize: 15, paddingHorizontal: 16 },
  lines: { gap: 2 },
  line: { fontSize: 15 },
  // WHY: iOS has no font family named "monospace"; Menlo is its built-in monospaced face.
  command: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) },
});

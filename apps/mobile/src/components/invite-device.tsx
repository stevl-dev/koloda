import { formatAppError } from "@koloda/app";
import type { IssuedPairing } from "@koloda/app";
import { formatPairingCode, formatTimeLeft, pairingSecondsLeft, useNow } from "@koloda/settings-react/sync-status";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { SettingsLinkRow, SettingsSection, SettingsTextRow } from "./settings-section";

// INVARIANT: hiding the code does not cancel it; it still expires on its own (SYNC.md §Inviting a Device).
export function InviteDevice() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { sync } = useMobileQueries();
  const [isOpen, setIsOpen] = useState(false);
  const { mutate, data, error, isPending, reset } = useMutation(sync.issuePairingMutation());

  if (!isOpen) {
    return (
      <SettingsSection>
        <SettingsLinkRow
          label={_(msg`mobile.sync.invite`)}
          isAction
          onPress={() => {
            setIsOpen(true);
            mutate();
          }}
        />
      </SettingsSection>
    );
  }

  const close = () => {
    setIsOpen(false);
    reset();
  };

  if (data) return <Pairing pairing={data} isPending={isPending} onNewCode={() => mutate()} onDone={close} />;

  return (
    <SettingsSection
      footer={
        error && (
          <Text accessibilityRole="alert" style={[styles.footer, { color: colors.danger }]}>
            {formatAppError(error, _).message}
          </Text>
        )
      }
    >
      {isPending && (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.muted} />
        </View>
      )}
      {error && (
        <SettingsLinkRow
          label={_(msg`mobile.sync.invite.new-code`)}
          isAction
          isDisabled={isPending}
          onPress={() => mutate()}
        />
      )}
      <SettingsLinkRow label={_(msg`mobile.sync.invite.done`)} isAction onPress={close} />
    </SettingsSection>
  );
}

type PairingProps = { pairing: IssuedPairing; isPending: boolean; onNewCode: () => void; onDone: () => void };

function Pairing({ pairing, isPending, onNewCode, onDone }: PairingProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const secondsLeft = pairingSecondsLeft(pairing.expiresAt, useNow());
  const done = <SettingsLinkRow label={_(msg`mobile.sync.invite.done`)} isAction onPress={onDone} />;

  if (secondsLeft === 0) {
    return (
      <SettingsSection>
        <SettingsTextRow text={_(msg`mobile.sync.invite.expired`)} isMuted />
        <SettingsLinkRow
          label={_(msg`mobile.sync.invite.new-code`)}
          isAction
          isDisabled={isPending}
          onPress={onNewCode}
        />
        {done}
      </SettingsSection>
    );
  }

  const timeLeft = formatTimeLeft(secondsLeft);
  return (
    <SettingsSection
      title={_(msg`mobile.sync.invite.message`)}
      footer={
        <Text style={[styles.footer, { color: colors.muted }]}>
          {_(msg`mobile.sync.invite.expires-in ${timeLeft}`)}
        </Text>
      }
    >
      <CopyRow
        label={_(msg`mobile.sync.invite.code`)}
        value={formatPairingCode(pairing.code)}
        copyLabel={_(msg`mobile.sync.invite.copy-code`)}
      />
      <CopyRow
        label={_(msg`mobile.sync.server-url`)}
        value={pairing.serverUrl}
        copyLabel={_(msg`mobile.sync.invite.copy-server-url`)}
      />
      {done}
    </SettingsSection>
  );
}

type CopyRowProps = { label: string; value: string; copyLabel: string };

function CopyRow({ label, value, copyLabel }: CopyRowProps) {
  const { _ } = useLingui();
  const colors = useAppColors();

  return (
    <View style={styles.copyRow}>
      <View style={styles.value}>
        <Text style={[styles.copyLabel, { color: colors.muted }]}>{label}</Text>
        <Text selectable style={[styles.code, { color: colors.text }]}>
          {value}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copyLabel}
        hitSlop={8}
        onPress={() => void Clipboard.setStringAsync(value)}
      >
        {({ pressed }) => (
          <Text style={[styles.copy, { color: colors.link, opacity: pressed ? 0.5 : 1 }]}>
            {_(msg`mobile.sync.invite.copy`)}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { minHeight: 44, justifyContent: "center" },
  copyRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  value: { flex: 1, gap: 2 },
  copyLabel: { fontSize: 13 },
  // WHY: iOS has no font family named "monospace"; Menlo is its built-in monospaced face.
  code: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 17 },
  copy: { fontSize: 17 },
  footer: { fontSize: 13 },
});

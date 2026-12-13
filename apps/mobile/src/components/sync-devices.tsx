import { formatAppError } from "@koloda/app";
import type { SyncDevice } from "@koloda/app";
import { queryKeys, useTimestampFormatter } from "@koloda/core-react";
import { relatedDevices, SYNC_PLATFORM_LABELS } from "@koloda/settings-react/sync-status";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import {
  SettingsLinkRow,
  SettingsSection,
  SettingsSeparator,
  SettingsSwitchRow,
  SettingsTextRow,
} from "./settings-section";

export function SyncDevices() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { sync } = useMobileQueries();
  const query = useQuery(sync.getDevicesQuery());
  const devices = query.data?.filter((device) => !device.isRevoked) ?? [];

  if (!query.error && devices.length === 0) return null;
  return (
    <SettingsSection
      title={_(msg`mobile.sync.devices`)}
      footer={
        query.error && (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
            {formatAppError(query.error, _).message}
          </Text>
        )
      }
    >
      {devices.map((device) => (
        <DeviceRow key={device.id} device={device} devices={query.data ?? []} />
      ))}
      {query.error && (
        <SettingsLinkRow label={_(msg`mobile.sync.devices.retry`)} isAction onPress={() => void query.refetch()} />
      )}
    </SettingsSection>
  );
}

type DeviceRowProps = { device: SyncDevice; devices: SyncDevice[] };

function DeviceRow({ device, devices }: DeviceRowProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const formatTimestamp = useTimestampFormatter();
  const queryClient = useQueryClient();
  const { sync } = useMobileQueries();
  const [isConfirming, setIsConfirming] = useState(false);
  const [alsoRemoved, setAlsoRemoved] = useState<string[]>([]);
  const { mutate, error, isPending, reset } = useMutation(sync.revokeDeviceMutation());
  const related = relatedDevices(device, devices);
  const name = device.name;
  const lastSeen = formatTimestamp(new Date(device.lastSeenAt), "datetime");
  const muted = [styles.caption, { color: colors.muted }];
  const status = device.isSelf
    ? _(msg`mobile.sync.devices.this-device`)
    : _(msg`mobile.sync.devices.last-seen ${lastSeen}`);

  const close = () => {
    setIsConfirming(false);
    setAlsoRemoved([]);
    reset();
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.sync.devices() });

  const remove = (ids: string[]) => {
    const [id, ...rest] = ids;
    mutate(
      { id },
      {
        onSuccess: () => {
          if (rest.length > 0) {
            remove(rest);
            return;
          }
          close();
          void refresh();
        },
        // WHY: the devices before the failed one are already removed, so the list reloads to show what is left.
        onError: () => void refresh(),
      },
    );
  };

  return (
    <View>
      <View style={styles.device}>
        <View style={styles.deviceText}>
          <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
          <Text style={muted}>{`${SYNC_PLATFORM_LABELS[device.platform]} · ${status}`}</Text>
        </View>
        {!device.isSelf && !isConfirming && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setIsConfirming(true)}>
            {({ pressed }) => (
              <Text style={[styles.name, { color: colors.danger, opacity: pressed ? 0.5 : 1 }]}>
                {_(msg`mobile.sync.devices.remove`)}
              </Text>
            )}
          </Pressable>
        )}
      </View>
      {isConfirming && (
        // WHY: the confirmation lists the devices that came from this one, each with a switch, which an alert
        // cannot hold, so it opens under the device's row instead.
        <>
          <SettingsSeparator />
          <SettingsTextRow text={_(msg`mobile.sync.devices.remove.message ${name}`)} />
          {related.length > 0 && (
            <>
              <SettingsSeparator />
              <SettingsTextRow text={_(msg`mobile.sync.devices.remove.related`)} isMuted />
            </>
          )}
          {related.map((other) => {
            const relatedName = other.name;
            const label =
              other.forkedFromId === device.id
                ? _(msg`mobile.sync.devices.remove.copy ${relatedName}`)
                : _(msg`mobile.sync.devices.remove.invited ${relatedName}`);
            return (
              <Fragment key={other.id}>
                <SettingsSeparator />
                <SettingsSwitchRow
                  label={label}
                  value={alsoRemoved.includes(other.id)}
                  onChange={(isSelected) =>
                    setAlsoRemoved((ids) => (isSelected ? [...ids, other.id] : ids.filter((id) => id !== other.id)))
                  }
                />
              </Fragment>
            );
          })}
          {error && (
            <>
              <SettingsSeparator />
              <View style={styles.error}>
                <Text accessibilityRole="alert" style={[styles.caption, { color: colors.danger }]}>
                  {formatAppError(error, _).message}
                </Text>
              </View>
            </>
          )}
          <SettingsSeparator />
          <SettingsLinkRow
            label={_(msg`mobile.sync.devices.remove.confirm`)}
            isAction
            isDestructive
            isDisabled={isPending}
            onPress={() => remove([device.id, ...alsoRemoved])}
          />
          <SettingsSeparator />
          <SettingsLinkRow label={_(msg`mobile.sync.cancel`)} isAction isDisabled={isPending} onPress={close} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  device: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  deviceText: { flex: 1, gap: 2 },
  name: { fontSize: 17 },
  caption: { fontSize: 15 },
  error: { paddingHorizontal: 16, paddingVertical: 11 },
});

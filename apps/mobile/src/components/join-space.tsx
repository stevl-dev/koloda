import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import type { ErrorCode, JoinData } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { joinSchema, syncKnownIdsAtom, useFormatBytes } from "@koloda/settings-react/sync-status";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useState } from "react";
import { Platform, StyleSheet, Text, TextInput } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { SettingsLinkRow, SettingsRow, SettingsSection } from "./settings-section";

// WHY: the device's model is the closest React Native gets to its name without another package, and React Native
// reports it only on Android. On iOS the kind of device is the name: iOS gives an app the name the user chose only
// with an entitlement, and otherwise answers "iPhone" or "iPad" itself.
function defaultDeviceName(): string {
  if (Platform.OS === "ios") return Platform.isPad ? "iPad" : "iPhone";
  const { Model } = Platform.constants as { Model?: string };
  return Model ?? Platform.OS;
}

export function JoinSpace() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { sync } = useMobileQueries();
  const setKnownIds = useSetAtom(syncKnownIdsAtom);
  const [serverUrl, setServerUrl] = useState("");
  const [code, setCode] = useState("");
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const formatBytes = useFormatBytes();
  const [request, setRequest] = useState<JoinData | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const preview = useMutation(sync.previewMutation());
  const join = useMutation({
    ...sync.joinMutation(),
    onSuccess: (result) => {
      // INVARIANT: a used database's status waits for Add or Replace; the Sync screen asks, with this count.
      setKnownIds(result.mode === "used" ? result.knownIds : null);
      // WHY: a list cached before a leave still marks the old device as this one.
      queryClient.removeQueries({ queryKey: queryKeys.sync.devices() });
      queryClient.setQueryData(queryKeys.sync.status(), result.status);
    },
  });

  const handlePreview = () => {
    const parsed = joinSchema.safeParse({ serverUrl, code, deviceName });
    if (!parsed.success) {
      preview.reset();
      setInvalid(
        parsed.error.issues.map((issue) => {
          // WHY: the catalog renders the name's limit from the issue; an `AppError` would drop it.
          const content = ERROR_MESSAGES[issue.message as ErrorCode] ?? ERROR_MESSAGES.unknown;
          return typeof content === "function" ? _(content(issue as never)) : _(content);
        }),
      );
      return;
    }
    setInvalid([]);
    setRequest(parsed.data);
    preview.mutate({ serverUrl: parsed.data.serverUrl, code: parsed.data.code });
  };

  const failure = preview.error ?? join.error;
  const messages = failure ? [formatAppError(failure, _).message] : invalid;
  const errors = messages.map((message) => (
    <Text key={message} accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
      {message}
    </Text>
  ));

  if (preview.data && request) {
    const { spaceName, counts, bytes } = preview.data;
    const decks = counts.decks ?? 0;
    const cards = counts.cards ?? 0;
    const reviews = counts.reviews ?? 0;
    const size = formatBytes(bytes);
    const muted = [styles.detail, { color: colors.muted }];
    return (
      <>
        <SettingsSection footer={errors.length > 0 && errors}>
          <SettingsRow
            label={spaceName}
            below={
              <>
                <Text style={muted}>{_(msg`mobile.sync.preview-counts ${decks} ${cards} ${reviews}`)}</Text>
                <Text style={muted}>{_(msg`mobile.sync.preview-size ${size}`)}</Text>
              </>
            }
          >
            {null}
          </SettingsRow>
        </SettingsSection>
        <SettingsSection>
          <SettingsLinkRow
            label={_(msg`mobile.sync.join`)}
            isAction
            isDisabled={join.isPending}
            onPress={() => join.mutate(request)}
          />
          <SettingsLinkRow
            label={_(msg`mobile.sync.back`)}
            isAction
            isDisabled={join.isPending}
            onPress={() => {
              preview.reset();
              join.reset();
            }}
          />
        </SettingsSection>
      </>
    );
  }

  const isFilled = Boolean(serverUrl.trim() && code.trim() && deviceName.trim());
  const input = [styles.input, { color: colors.text }];
  const serverLabel = _(msg`mobile.sync.server-url`);
  const codeLabel = _(msg`mobile.sync.code`);
  const deviceLabel = _(msg`mobile.sync.device-name`);
  const required = _(msg`mobile.sync.required`);
  return (
    <>
      <SettingsSection footer={errors.length > 0 && errors}>
        <SettingsRow label={serverLabel}>
          <TextInput
            accessibilityLabel={serverLabel}
            placeholder={required}
            placeholderTextColor={colors.muted}
            style={input}
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        </SettingsRow>
        <SettingsRow label={codeLabel}>
          <TextInput
            accessibilityLabel={codeLabel}
            placeholder={required}
            placeholderTextColor={colors.muted}
            style={input}
            value={code}
            onChangeText={setCode}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </SettingsRow>
        <SettingsRow label={deviceLabel}>
          <TextInput
            accessibilityLabel={deviceLabel}
            placeholder={required}
            placeholderTextColor={colors.muted}
            style={input}
            value={deviceName}
            onChangeText={setDeviceName}
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection>
        <SettingsLinkRow
          label={_(msg`mobile.sync.preview`)}
          isAction
          isDisabled={!isFilled || preview.isPending}
          onPress={handlePreview}
        />
      </SettingsSection>
    </>
  );
}

const styles = StyleSheet.create({
  input: { flex: 1, minHeight: 32, fontSize: 17, textAlign: "right" },
  detail: { fontSize: 15 },
  error: { fontSize: 13 },
});

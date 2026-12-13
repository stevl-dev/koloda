import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { IMAGE_POLICIES } from "../host/image-downloads";
import type { DownloadKind, ImagePolicy } from "../host/image-downloads";
import { useMobileQueries } from "../host/queries-context";
import { SettingsCheckRow, SettingsSection } from "./settings-section";

const TITLES: Record<DownloadKind, MessageDescriptor> = {
  images: msg`mobile.sync.images`,
  media: msg`mobile.sync.media`,
};

const LABELS: Record<ImagePolicy, MessageDescriptor> = {
  always: msg`mobile.sync.images.always`,
  unmetered: msg`mobile.sync.images.unmetered`,
  whenShown: msg`mobile.sync.images.when-shown`,
};

const HINTS: Record<DownloadKind, Record<ImagePolicy, MessageDescriptor>> = {
  images: {
    always: msg`mobile.sync.images.always.hint`,
    unmetered: msg`mobile.sync.images.unmetered.hint`,
    whenShown: msg`mobile.sync.images.when-shown.hint`,
  },
  media: {
    always: msg`mobile.sync.media.always.hint`,
    unmetered: msg`mobile.sync.media.unmetered.hint`,
    whenShown: msg`mobile.sync.media.when-shown.hint`,
  },
};

export function ImageDownloadsSetting({ kind }: { kind: DownloadKind }) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { downloadPolicy } = useMobileQueries();
  const [policy, setPolicy] = useState(() => downloadPolicy.get(kind));

  return (
    <SettingsSection
      title={_(TITLES[kind])}
      footer={<Text style={[styles.hint, { color: colors.muted }]}>{_(HINTS[kind][policy])}</Text>}
    >
      {IMAGE_POLICIES.map((value) => (
        <SettingsCheckRow
          key={value}
          role="radio"
          label={_(LABELS[value])}
          isChecked={value === policy}
          onPress={() => {
            setPolicy(value);
            // WHY: the choice is saved before it is reported; a report that fails reaches the engine with the next
            // network change or start.
            downloadPolicy.save(kind, value).catch(() => {});
          }}
        />
      ))}
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13 },
});

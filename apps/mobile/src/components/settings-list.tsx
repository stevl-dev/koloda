import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { SettingsLinkRow, SettingsSection } from "./settings-section";
import { useSyncIndicator } from "./use-sync-indicator";
import type { SyncIndicator } from "./use-sync-indicator";

export function SettingsList() {
  const { _ } = useLingui();
  const router = useRouter();
  const indicator = useSyncIndicator();
  const indicatorLabels: Record<SyncIndicator, string> = {
    syncing: _(msg`mobile.sync.indicator.syncing`),
    upToDate: _(msg`mobile.sync.indicator.up-to-date`),
    attention: _(msg`mobile.sync.indicator.attention`),
  };
  const screens = [
    { href: "/settings/interface", title: _(msg`mobile.settings.interface`), detail: null },
    { href: "/settings/learning", title: _(msg`mobile.settings.learning`), detail: null },
    { href: "/settings/ai", title: _(msg`mobile.settings.ai`), detail: null },
    { href: "/settings/sync", title: _(msg`mobile.settings.sync`), detail: indicator },
  ] as const;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SettingsSection>
        {screens.map(({ href, title, detail }) => (
          <SettingsLinkRow
            key={href}
            label={title}
            detail={detail ? indicatorLabels[detail] : undefined}
            isDetailDanger={detail === "attention"}
            onPress={() => router.push(href)}
          />
        ))}
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
});

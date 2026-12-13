import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { SettingsLinkRow, SettingsSection } from "./settings-section";

export function MoreList() {
  const { _ } = useLingui();
  const router = useRouter();
  const screens = [
    // INVARIANT: each `icon` names a drawable and an imageset `bun run gen:tab-icons` writes
    // (`tools/generate-tab-icons.ts`), which `plugins/with-tab-icons.js` copies into the native projects.
    { href: "/more/presets", title: _(msg`mobile.presets.title`), icon: "more_presets" },
    { href: "/more/templates", title: _(msg`mobile.templates.title`), icon: "more_templates" },
  ] as const;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <SettingsSection hasRowIcons>
        {screens.map(({ href, title, icon }) => (
          <SettingsLinkRow key={href} label={title} icon={icon} onPress={() => router.push(href)} />
        ))}
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
});

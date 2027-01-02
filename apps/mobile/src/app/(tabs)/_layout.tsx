import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { NativeTabs } from "expo-router/native-tabs";
import { useAppColors } from "../../colors";
import { useSyncIndicator } from "../../components/use-sync-indicator";

export default function TabsLayout() {
  const { _ } = useLingui();
  const colors = useAppColors();
  const indicator = useSyncIndicator();

  return (
    // INVARIANT: each `xcasset` names an imageset `bun run gen:tab-icons` writes to `assets/tab-icons-ios/`
    // (`tools/generate-tab-icons.ts`); `plugins/with-tab-icons.js` copies it into the native project.
    <NativeTabs
      backgroundColor={colors.surface}
      labelStyle={{ default: { color: colors.muted }, selected: { color: colors.text } }}
      iconColor={{ default: colors.muted, selected: colors.text }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon xcasset="tab_lessons" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.lessons`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="decks">
        <NativeTabs.Trigger.Icon xcasset="tab_decks" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.decks`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="assistant">
        <NativeTabs.Trigger.Icon xcasset="tab_assistant" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.assistant`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon xcasset="tab_settings" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.settings`)}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={indicator !== "attention"} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Icon xcasset="tab_more" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.more`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

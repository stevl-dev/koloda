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
    // INVARIANT: each `drawable` and `xcasset` names a file `bun run gen:tab-icons` writes to `assets/tab-icons/` and
    // an imageset it writes to `assets/tab-icons-ios/` (`tools/generate-tab-icons.ts`); `plugins/with-tab-icons.js`
    // copies them into the native projects.
    <NativeTabs
      backgroundColor={colors.surface}
      labelStyle={{ default: { color: colors.muted }, selected: { color: colors.text } }}
      iconColor={{ default: colors.muted, selected: colors.text }}
      indicatorColor={colors.codeBackground}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon drawable="tab_lessons" xcasset="tab_lessons" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.lessons`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="decks">
        <NativeTabs.Trigger.Icon drawable="tab_decks" xcasset="tab_decks" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.decks`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="assistant">
        <NativeTabs.Trigger.Icon drawable="tab_assistant" xcasset="tab_assistant" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.assistant`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon drawable="tab_settings" xcasset="tab_settings" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.settings`)}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={indicator !== "attention"} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Icon drawable="tab_more" xcasset="tab_more" />
        <NativeTabs.Trigger.Label>{_(msg`mobile.tabs.more`)}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

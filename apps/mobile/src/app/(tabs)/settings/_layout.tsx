import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack } from "expo-router";
import { stackScreenOptions } from "../../../components/stack-screen-options";
import { tabScreenLayout } from "../../../components/tab-screen-layout";

export default function SettingsLayout() {
  const { _ } = useLingui();

  return (
    <Stack screenOptions={stackScreenOptions} screenLayout={tabScreenLayout}>
      <Stack.Screen name="index" options={{ title: _(msg`mobile.settings.title`) }} />
      <Stack.Screen name="interface" options={{ title: _(msg`mobile.settings.interface`) }} />
      <Stack.Screen name="learning" options={{ title: _(msg`mobile.settings.learning`) }} />
      <Stack.Screen name="ai" options={{ title: _(msg`mobile.settings.ai`) }} />
      <Stack.Screen name="assistant" options={{ title: _(msg`mobile.settings.assistant`) }} />
      <Stack.Screen name="sync" options={{ title: _(msg`mobile.settings.sync`) }} />
    </Stack>
  );
}

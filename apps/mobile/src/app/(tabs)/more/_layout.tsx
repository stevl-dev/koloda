import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack } from "expo-router";
import { stackScreenOptions } from "../../../components/stack-screen-options";

export default function MoreLayout() {
  const { _ } = useLingui();

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: _(msg`mobile.more.title`) }} />
      <Stack.Screen name="presets" options={{ title: _(msg`mobile.presets.title`) }} />
      <Stack.Screen name="templates" options={{ title: _(msg`mobile.templates.title`) }} />
    </Stack>
  );
}

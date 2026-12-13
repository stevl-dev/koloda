import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack } from "expo-router";
import { stackScreenOptions } from "../../../components/stack-screen-options";

export default function AssistantLayout() {
  const { _ } = useLingui();

  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="index" options={{ title: _(msg`mobile.assistant.title`) }} />
    </Stack>
  );
}

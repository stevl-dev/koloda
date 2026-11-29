import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack } from "expo-router";
import { ModelPicker } from "../../../components/model-picker";

export default function ConversationModelRoute() {
  const { _ } = useLingui();

  return (
    <>
      <Stack.Screen options={{ title: _(msg`mobile.assistant.model.title`) }} />
      <ModelPicker />
    </>
  );
}

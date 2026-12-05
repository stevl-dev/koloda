import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { OptimizePreset } from "../../../components/optimize-preset";

export default function OptimizePresetRoute() {
  const { _ } = useLingui();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <>
      <Stack.Screen options={{ title: _(msg`mobile.presets.optimize.title`) }} />
      <OptimizePreset algorithmId={id} onDone={() => router.back()} />
    </>
  );
}

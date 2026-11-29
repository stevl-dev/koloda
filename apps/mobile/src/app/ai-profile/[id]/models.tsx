import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { AIProfileModels } from "../../../components/ai-profile-models";
import { useMobileQueries } from "../../../host/queries-context";

export default function AIProfileModelsRoute() {
  const { _ } = useLingui();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getAIProfilesQuery } = useMobileQueries();
  const profile = useQuery(getAIProfilesQuery()).data?.find((item) => item.id === id);

  return (
    <>
      <Stack.Screen options={{ title: _(msg`mobile.settings.ai.models`) }} />
      {profile && <AIProfileModels profile={profile} onSaved={() => router.back()} />}
    </>
  );
}

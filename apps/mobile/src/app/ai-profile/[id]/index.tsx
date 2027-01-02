import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView, StyleSheet } from "react-native";
import { EditAIProfile } from "../../../components/edit-ai-profile";
import { useKeyboardOffset } from "../../../components/use-keyboard-offset";
import { useMobileQueries } from "../../../host/queries-context";

export default function AIProfileRoute() {
  const { _ } = useLingui();
  const router = useRouter();
  const keyboardOffset = useKeyboardOffset();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getAIProfilesQuery } = useMobileQueries();
  const profile = useQuery(getAIProfilesQuery()).data?.find((item) => item.id === id);

  return (
    // WHY: Android draws edge to edge, so the window does not resize for the keyboard; the screen pads itself.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={styles.screen}>
      <Stack.Screen options={{ title: profile?.title || _(msg`mobile.settings.ai.untitled`) }} />
      {profile && (
        <EditAIProfile
          profile={profile}
          onModels={() => router.push({ pathname: "/ai-profile/[id]/models", params: { id } })}
          onDone={() => router.back()}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

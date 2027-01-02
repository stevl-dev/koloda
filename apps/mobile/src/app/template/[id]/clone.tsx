import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView, StyleSheet } from "react-native";
import { CloneTemplate } from "../../../components/clone-template";
import { useKeyboardOffset } from "../../../components/use-keyboard-offset";

export default function CloneTemplateRoute() {
  const { _ } = useLingui();
  const router = useRouter();
  const keyboardOffset = useKeyboardOffset();
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    // WHY: Android draws edge to edge, so the window does not resize for the keyboard; the screen pads itself.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={styles.screen}>
      <Stack.Screen options={{ title: _(msg`mobile.templates.clone`) }} />
      {/* WHY: replace, so back from the clone returns to its source, not to an emptied form. */}
      <CloneTemplate
        sourceId={id}
        onCloned={(template) => router.replace({ pathname: "/template/[id]", params: { id: template.id } })}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

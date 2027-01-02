import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack, useLocalSearchParams } from "expo-router";
import { KeyboardAvoidingView, StyleSheet } from "react-native";
import { CardPreview } from "../../../../../components/card-preview";
import { useKeyboardOffset } from "../../../../../components/use-keyboard-offset";

export default function CardPreviewRoute() {
  const { _ } = useLingui();
  const keyboardOffset = useKeyboardOffset();
  const { id, cardId } = useLocalSearchParams<{ id: string; cardId: string }>();

  return (
    // WHY: Android draws edge to edge, so the window does not resize for the keyboard; the screen pads itself.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={styles.screen}>
      <Stack.Screen options={{ title: _(msg`mobile.card.preview-title`) }} />
      <CardPreview deckId={id} cardId={cardId} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

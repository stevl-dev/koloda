import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView, StyleSheet } from "react-native";
import { DeckDetails } from "../../../components/deck-details";
import { useKeyboardOffset } from "../../../components/use-keyboard-offset";

export default function DeckDetailsRoute() {
  const { _ } = useLingui();
  const router = useRouter();
  const keyboardOffset = useKeyboardOffset();
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    // WHY: Android draws edge to edge, so the window does not resize for the keyboard; the screen pads itself.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={styles.screen}>
      <Stack.Screen options={{ title: _(msg`mobile.decks.details`) }} />
      <DeckDetails deckId={id} onDeleted={() => router.dismissTo("/decks")} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

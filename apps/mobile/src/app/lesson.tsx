import { LESSON_TYPES } from "@koloda/srs";
import type { LessonType } from "@koloda/srs";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAvoidingView, StyleSheet } from "react-native";
import { useKeyboardOffset } from "../components/use-keyboard-offset";
import { LessonScreen } from "../lesson/lesson-screen";
import { useLeaveConfirmation } from "../lesson/use-leave-confirmation";

export default function LessonRoute() {
  const { type, deckId } = useLocalSearchParams<{ type: LessonType; deckId?: string }>();
  const router = useRouter();
  const keyboardOffset = useKeyboardOffset();
  useLeaveConfirmation();
  // WHY: a `koloda://lesson` link can carry any type; the lesson state takes only the app's own.
  if (!(LESSON_TYPES as readonly string[]).includes(type)) return <Redirect href="/" />;
  return (
    // WHY: Android draws edge to edge, so the window does not resize for the keyboard; the screen pads itself.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={styles.screen}>
      <LessonScreen type={type} deckId={deckId} onDone={() => router.back()} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

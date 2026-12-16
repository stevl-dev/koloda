import {
  cancelLessonTerminationAtom,
  lessonPhaseAtom,
  requestLessonTerminationAtom,
} from "@koloda/srs-react/lesson-state";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { usePreventRemove } from "expo-router";
import { useAtomValue, useSetAtom } from "jotai";
import { Alert, Platform, TurboModuleRegistry } from "react-native";
import type { TurboModule } from "react-native";

// React Native's Android dialog module, which `Alert.alert` wraps (`NativeDialogManagerAndroid` in react-native).
interface DialogManagerAndroid extends TurboModule {
  readonly getConstants: () => { buttonClicked: string; buttonPositive: number };
  readonly showAlert: (
    config: { buttonNegative: string; buttonPositive: string; cancelable: boolean },
    onError: (error: string) => void,
    onAction: (action: string, buttonKey?: number) => void,
  ) => void;
}

// INVARIANT: call from the lesson route; the guard needs the navigator's screen, which the lesson screen's tests lack.
export function useLeaveConfirmation() {
  const { _ } = useLingui();
  const phase = useAtomValue(lessonPhaseAtom);
  const requestTermination = useSetAtom(requestLessonTerminationAtom);
  const cancelTermination = useSetAtom(cancelLessonTerminationAtom);
  // INVARIANT: only a lesson loading or studying cards asks before it ends (LESSON-SESSION.md §Phases).
  const isGuarded = phase === "loading-cards" || phase === "studying";

  // WHY: the back button, the back gesture, and the header's back control all remove the screen, so one guard on
  // removal covers each of them.
  usePreventRemove(isGuarded, ({ repeat }) => {
    // WHY: the open request holds the card as it was, so nothing can be submitted or graded behind the dialog.
    requestTermination();
    const continueLabel = _(msg`mobile.lesson.leave.continue`);
    const endLabel = _(msg`mobile.lesson.leave.end`);
    if (Platform.OS === "ios") {
      Alert.alert("", undefined, [
        { text: continueLabel, style: "cancel", onPress: () => cancelTermination() },
        { text: endLabel, style: "destructive", onPress: () => repeat() },
      ]);
      return;
    }
    // WORKAROUND: the dialog has only its two buttons, and `Alert.alert` cannot show that on Android: it sends a
    // missing title or message as '', and Android draws an empty block for each. The module draws only what its
    // config holds; it exists on Android only.
    const dialogs = TurboModuleRegistry.getEnforcing<DialogManagerAndroid>("DialogManagerAndroid");
    const { buttonClicked, buttonPositive } = dialogs.getConstants();
    dialogs.showAlert(
      {
        buttonNegative: continueLabel,
        buttonPositive: endLabel,
        cancelable: true,
      },
      () => cancelTermination(),
      (action, buttonKey) => {
        if (action === buttonClicked && buttonKey === buttonPositive) repeat();
        else cancelTermination();
      },
    );
  });
}

import {
  cancelLessonTerminationAtom,
  lessonPhaseAtom,
  requestLessonTerminationAtom,
} from "@koloda/srs-react/lesson-state";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { usePreventRemove } from "expo-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useAskInSheet } from "../parts/sheet-root";

// INVARIANT: call from the lesson route; the guard needs the navigator's screen, which the lesson screen's tests lack.
export function useLeaveConfirmation() {
  const { _ } = useLingui();
  const ask = useAskInSheet();
  const phase = useAtomValue(lessonPhaseAtom);
  const requestTermination = useSetAtom(requestLessonTerminationAtom);
  const cancelTermination = useSetAtom(cancelLessonTerminationAtom);
  // INVARIANT: only a lesson loading or studying cards asks before it ends (LESSON-SESSION.md §Phases).
  const isGuarded = phase === "loading-cards" || phase === "studying";

  // WHY: the back button, the back gesture, and the header's back control all remove the screen, so one guard on
  // removal covers each of them.
  usePreventRemove(isGuarded, ({ repeat }) => {
    // WHY: the open request holds the card as it was, so nothing can be submitted or graded behind the sheet.
    requestTermination();
    const resume = () => cancelTermination();
    ask({
      title: _(msg`mobile.lesson.title`),
      isTitleHidden: true,
      layout: "column",
      actions: [
        { label: _(msg`mobile.lesson.leave.continue`), kind: "main", onPress: resume },
        { label: _(msg`mobile.lesson.leave.end`), kind: "grey", onPress: repeat },
      ],
      onDismiss: resume,
    });
  });
}

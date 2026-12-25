import { useBlocker } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { requestLessonTerminationAtom } from "./lesson-actions";
import { lessonPhaseAtom } from "./lesson-selectors";

// INVARIANT: call from the route that shows the lesson; `Lesson` itself also renders without a router.
export function useLessonBackConfirmation() {
  const phase = useAtomValue(lessonPhaseAtom);
  const requestTermination = useSetAtom(requestLessonTerminationAtom);

  useBlocker({
    disabled: phase !== "loading-cards" && phase !== "studying",
    // WHY: on by default, it would keep the desktop window from closing during a lesson.
    enableBeforeUnload: false,
    shouldBlockFn: ({ action }) => {
      // WHY: the router undoes a blocked step by going one step forward, which is right only after Back.
      if (action !== "BACK") return false;
      requestTermination();
      return true;
    },
  });
}

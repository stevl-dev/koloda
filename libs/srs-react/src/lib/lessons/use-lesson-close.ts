import { onboardingAtom, refreshKinds } from "@koloda/core-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback } from "react";
import { closeLessonStateAtom } from "./lesson-actions";
import { lessonRequestAtom } from "./lesson-selectors";

type UseLessonCloseResult = {
  closeLesson: () => void;
};

// INVARIANT: Full close path (reset state, refresh queries).
// Do not call closeLessonStateAtom from UI. Do not remount useLessonSession for close.
export function useLessonClose(): UseLessonCloseResult {
  const queryClient = useQueryClient();
  const closeLessonState = useSetAtom(closeLessonStateAtom);
  const isIntro = !!useAtomValue(lessonRequestAtom)?.introPass;
  const setOnboarding = useSetAtom(onboardingAtom);

  const closeLesson = useCallback(() => {
    closeLessonState();
    setOnboarding((current) => {
      if (!current) return current;
      // INVARIANT: closing the intro before its finish screen skips it, whichever control closed it (ONBOARDING.md).
      // Reaching the finish screen already marked it completed, which a close keeps.
      if (isIntro) return current.intro === "offered" ? { ...current, intro: "skipped" } : current;
      return current.gradeHint === "showing" ? { ...current, gradeHint: "shown" } : current;
    });
    // WHY: grades are written while the lesson is open and refreshed here, once. A refresh per grade would
    // refetch the lesson list and the cards table under the open lesson (docs/decisions/CACHE-REFRESH.md).
    refreshKinds(queryClient, ["cards", "reviews"]);
  }, [closeLessonState, isIntro, queryClient, setOnboarding]);

  return { closeLesson };
}

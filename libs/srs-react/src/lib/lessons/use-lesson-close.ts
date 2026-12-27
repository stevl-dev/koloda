import { onboardingAtom } from "@koloda/core-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback } from "react";
import { closeLessonStateAtom } from "./lesson-actions";
import { lessonHasReachedCardsAtom, lessonRequestAtom } from "./lesson-selectors";
import { refreshAfterLesson } from "./refresh-after-lesson";

type UseLessonCloseResult = {
  closeLesson: () => void;
};

// INVARIANT: Full close path (reset state, refresh queries).
// Do not call closeLessonStateAtom from UI. Do not remount useLessonSession for close.
export function useLessonClose(): UseLessonCloseResult {
  const queryClient = useQueryClient();
  const closeLessonState = useSetAtom(closeLessonStateAtom);
  const isIntro = !!useAtomValue(lessonRequestAtom)?.introPass;
  const hasReachedCards = useAtomValue(lessonHasReachedCardsAtom);
  const setOnboarding = useSetAtom(onboardingAtom);

  const closeLesson = useCallback(() => {
    closeLessonState();
    setOnboarding((current) => {
      if (!current) return current;
      // INVARIANT: closing the intro before its finish screen skips it, whichever control closed it (ONBOARDING.md).
      // Reaching the finish screen already marked it completed, which a close keeps.
      if (isIntro) return current.intro === "offered" ? { ...current, intro: "skipped" } : current;
      // INVARIANT: only a lesson that reached its cards uses up the hints; a quit may have left them for a later one
      // (ONBOARDING.md §Grade Hints).
      return hasReachedCards && current.gradeHint === "showing" ? { ...current, gradeHint: "shown" } : current;
    });
    refreshAfterLesson(queryClient);
  }, [closeLessonState, hasReachedCards, isIntro, queryClient, setOnboarding]);

  return { closeLesson };
}

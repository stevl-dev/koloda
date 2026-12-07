import { onboardingAtom } from "@koloda/core-react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { lessonPhaseAtom, lessonRequestAtom } from "./lesson-selectors";

export const lessonGradeHintAtom = atom(
  (get) => !get(lessonRequestAtom)?.introPass && get(onboardingAtom)?.gradeHint === "showing",
);

// INVARIANT: mount once, from Lesson(). The first real lesson to reach its cards on a device that skipped the intro
// takes the hint; finishing the intro, or having no onboarding state, means no hint (ONBOARDING.md §Grade Hints).
export function useLessonGradeHint() {
  const onboarding = useAtomValue(onboardingAtom);
  const setOnboarding = useSetAtom(onboardingAtom);
  const isStudying = useAtomValue(lessonPhaseAtom) === "studying";
  const isIntro = !!useAtomValue(lessonRequestAtom)?.introPass;
  const canTakeHint = !!onboarding && onboarding.intro !== "completed" && !onboarding.gradeHint;

  useEffect(() => {
    if (isStudying && !isIntro && canTakeHint) {
      setOnboarding((current) => current && { ...current, gradeHint: "showing" });
    }
  }, [isStudying, isIntro, canTakeHint, setOnboarding]);
}

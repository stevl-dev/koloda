import { onboardingAtom } from "@koloda/core-react";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { lessonPhaseAtom, lessonRequestAtom } from "./lesson-selectors";
import { useOpenLessonIntro } from "./use-open-lesson-intro";

// INVARIANT: mount once, beside the lesson dialog's own mount (the Dashboard); the intro opens in that dialog.
export function useLessonIntroOnboarding() {
  const isOffered = useAtomValue(onboardingAtom)?.intro === "offered";
  const setOnboarding = useSetAtom(onboardingAtom);
  const phase = useAtomValue(lessonPhaseAtom);
  const request = useAtomValue(lessonRequestAtom);
  const openLessonIntro = useOpenLessonIntro();
  const hasFinishedIntro = phase === "finished" && request?.introPass === "second";

  useEffect(() => {
    // WHY: an offered intro opens by itself until it is skipped or finished, so quitting mid-intro offers it again.
    // It waits for a real lesson to close; it never opens over one.
    if (isOffered && phase === "closed") openLessonIntro();
  }, [isOffered, phase, openLessonIntro]);

  useEffect(() => {
    if (hasFinishedIntro) setOnboarding((current) => ({ ...current, intro: "completed" }));
  }, [hasFinishedIntro, setOnboarding]);
}

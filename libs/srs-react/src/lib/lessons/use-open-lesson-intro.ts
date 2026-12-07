import { useLingui } from "@lingui/react";
import { useSetAtom } from "jotai";
import { useCallback } from "react";
import { INTRO_CARDS } from "./lesson-intro-cards";
import { openLessonIntroAtom } from "./lesson-intro-host";

export function useOpenLessonIntro() {
  const { _ } = useLingui();
  const openLessonIntro = useSetAtom(openLessonIntroAtom);

  return useCallback(() => {
    openLessonIntro(INTRO_CARDS.map(({ front, back }) => ({ front: _(front), back: _(back) })));
  }, [_, openLessonIntro]);
}

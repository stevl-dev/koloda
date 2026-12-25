import { queriesAtom, useHotkeyScope } from "@koloda/core-react";
import { useAtomValue } from "jotai";
import { useEffect, useEffectEvent } from "react";
import { lessonIntroHostAtom } from "./lesson-intro-host";
import { lessonIsOpenAtom, lessonRequestAtom } from "./lesson-selectors";
import { useLessonClose } from "./use-lesson-close";
import { useLessonSessionCore } from "./use-lesson-session-core";

type UseLessonSessionResult = {
  closeLesson: () => void;
};

// INVARIANT: Mount once from Lesson(). A second mount duplicates queries,
// initialize effects, uploader, and hotkey-scope effects.
export function useLessonSession(): UseLessonSessionResult {
  const isOpen = useAtomValue(lessonIsOpenAtom);
  const request = useAtomValue(lessonRequestAtom);
  const introHost = useAtomValue(lessonIntroHostAtom);
  const queries = useAtomValue(queriesAtom);
  const { closeLesson } = useLessonClose();

  useLessonSessionCore(request?.introPass && introHost ? introHost.queries : queries);
  useHotkeyScope("navigation", "block", isOpen);
  useHotkeyScope("grades", "enable", isOpen);

  // WHY: Forward, a link, or Back outside a session changes the page under the dialog. A lesson left open would come back
  // later with the cards it loaded before.
  // INVARIANT: reads the rendered `isOpen`. StrictMode runs the cleanup once right after mount, when the page may just
  // have opened the intro.
  const closeOnLeave = useEffectEvent(() => {
    if (isOpen) closeLesson();
  });
  useEffect(() => () => closeOnLeave(), []);

  return { closeLesson };
}

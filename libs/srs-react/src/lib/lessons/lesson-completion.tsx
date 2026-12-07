import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import type { HotkeyEntry } from "@koloda/app";
import { useAppHotkey } from "@koloda/core-react";
import { ErrorMessage } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import { LessonIntroLater, LessonIntroFinish } from "./lesson-intro-finish";
import { lessonLoadErrorAtom, lessonRequestAtom } from "./lesson-selectors";
import { useLessonClose } from "./use-lesson-close";

const ESCAPE_KEYS: HotkeyEntry = ["Escape"];

export function LessonCompletion() {
  const { _ } = useLingui();
  const loadError = useAtomValue(lessonLoadErrorAtom);
  const request = useAtomValue(lessonRequestAtom);
  const { closeLesson } = useLessonClose();

  useAppHotkey(ESCAPE_KEYS, () => closeLesson(), "grades");

  if (loadError != null) {
    return <ErrorMessage {...formatAppError(loadError, _, ERROR_MESSAGES["db.get"])} />;
  }

  if (request?.introPass === "first") return <LessonIntroLater />;
  if (request?.introPass === "second") return <LessonIntroFinish />;

  return <div className="text-xl font-semibold">{_(msg`lesson.completion.message`)}</div>;
}

import { dateFnsLocale, ERROR_MESSAGES, formatAppError } from "@koloda/app";
import type { HotkeyEntry } from "@koloda/app";
import { langAtom, useAppHotkey } from "@koloda/core-react";
import { ErrorMessage } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { formatDistanceStrict } from "date-fns";
import { useAtomValue } from "jotai";
import { LessonIntroLater, LessonIntroFinish } from "./lesson-intro-finish";
import { lessonLoadErrorAtom, lessonNextDueAtAtom, lessonRequestAtom } from "./lesson-selectors";
import { lessonGradeHintAtom } from "./use-lesson-grade-hint";
import { useLessonClose } from "./use-lesson-close";

const ESCAPE_KEYS: HotkeyEntry = ["Escape"];

export function LessonCompletion() {
  const { _ } = useLingui();
  const loadError = useAtomValue(lessonLoadErrorAtom);
  const request = useAtomValue(lessonRequestAtom);
  const isGradeHintShown = useAtomValue(lessonGradeHintAtom);
  const nextDueAt = useAtomValue(lessonNextDueAtAtom);
  const lang = useAtomValue(langAtom);
  const { closeLesson } = useLessonClose();

  useAppHotkey(ESCAPE_KEYS, () => closeLesson(), "grades");

  if (loadError != null) {
    return <ErrorMessage {...formatAppError(loadError, _, ERROR_MESSAGES["db.get"])} />;
  }

  if (request?.introPass === "first") return <LessonIntroLater />;
  if (request?.introPass === "second") return <LessonIntroFinish />;

  const message = <div className="text-xl font-semibold">{_(msg`lesson.completion.message`)}</div>;
  const now = Date.now();
  // WHY: a card already due would read as coming back "1 minute ago".
  if (!isGradeHintShown || nextDueAt == null || nextDueAt <= now) return message;

  // WHY: the suffix brings the preposition with it, since Russian inflects the unit that follows.
  const distance = formatDistanceStrict(nextDueAt, now, { locale: dateFnsLocale(lang), addSuffix: true });
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {message}
      <p>{_(msg`lesson.hint.next-due ${distance}`)}</p>
    </div>
  );
}

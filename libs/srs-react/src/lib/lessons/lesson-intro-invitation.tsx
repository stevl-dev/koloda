import type { HotkeyEntry } from "@koloda/app";
import { useAppHotkey } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useLessonClose } from "./use-lesson-close";

const ESCAPE_KEYS: HotkeyEntry = ["Escape"];

export function LessonIntroInvitation() {
  const { _ } = useLingui();
  const { closeLesson } = useLessonClose();

  useAppHotkey(ESCAPE_KEYS, () => closeLesson(), "grades", { ignoreInputs: false });

  return <p className="text-xl text-center max-w-md">{_(msg`lesson.intro.invitation`)}</p>;
}

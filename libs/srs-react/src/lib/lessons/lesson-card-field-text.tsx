import { DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import { queriesAtom } from "@koloda/core-react";
import { Fade, TextField, useMotionSetting } from "@koloda/ui";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { AnimatePresence, motion } from "motion/react";
import { LessonCardFieldTextDiff } from "./lesson-card-field-text-diff";
import type { FieldComponentProps } from "./lesson-card-field-types";

const lessonCardFieldValue = "break-all whitespace-pre-wrap text-center";

export function LessonCardFieldText({
  value,
  operation,
  fieldTitle,
  userValue,
  isSubmitted,
  isFirstInput,
  onFormChange,
  onSubmit,
}: FieldComponentProps) {
  const isMotionOn = useMotionSetting();
  const { getSettingsQuery } = useAtomValue(queriesAtom);
  const { data: learningSettings } = useQuery(getSettingsQuery("learning"));
  const typedAnswer = { ...DEFAULT_LEARNING_SETTINGS.typedAnswer, ...learningSettings?.content.typedAnswer };

  if (operation === "type") {
    return (
      <AnimatePresence mode="wait">
        {isSubmitted ? (
          <Fade className={lessonCardFieldValue} key="diff">
            <LessonCardFieldTextDiff userValue={userValue} correctValue={value} options={typedAnswer} />
          </Fade>
        ) : (
          <Fade className={lessonCardFieldValue} key="input">
            <TextField
              aria-label={fieldTitle}
              value={userValue}
              onChange={onFormChange}
              autoFocus={isFirstInput}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
                  e.preventDefault();
                  onSubmit();
                }
                e.continuePropagation();
              }}
            >
              <TextField.TextArea canAutoResize rows={1} maxRows={10} />
            </TextField>
          </Fade>
        )}
      </AnimatePresence>
    );
  }

  return (
    <motion.div className={lessonCardFieldValue} layout={isMotionOn}>
      {value}
    </motion.div>
  );
}

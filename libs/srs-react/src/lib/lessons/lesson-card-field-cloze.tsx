import { getClozeMarkdown, getClozeSegments } from "@koloda/srs";
import type { TemplateFieldType } from "@koloda/srs";
import { markdownToHtml } from "@koloda/srs/markdown-html";
import { useMotionSetting } from "@koloda/ui";
import { motion } from "motion/react";
import { useMemo, useRef } from "react";
import { useAttachmentImages } from "./use-attachment-images";

const clozeValue = "**:data-cloze:font-bold **:data-cloze:text-link";

export type LessonCardFieldClozeProps = {
  value: string;
  type: TemplateFieldType;
  clozeNumber: number;
  isSubmitted: boolean;
};

export function LessonCardFieldCloze({ value, type, clozeNumber, isSubmitted }: LessonCardFieldClozeProps) {
  const side = isSubmitted ? "back" : "front";
  const html = useMemo(
    () =>
      type === "markdown"
        ? markdownToHtml(getClozeMarkdown(value, clozeNumber, side), {
            shouldKeepAttachmentImages: true,
            hasClozeMarks: true,
          })
        : "",
    [value, type, clozeNumber, side],
  );
  const ref = useRef<HTMLDivElement>(null);
  const isMotionOn = useMotionSetting();
  useAttachmentImages(ref, html);

  if (type === "markdown") {
    return (
      <motion.div ref={ref} className={clozeValue} dangerouslySetInnerHTML={{ __html: html }} layout={isMotionOn} />
    );
  }

  return (
    <motion.div className={`${clozeValue} break-all whitespace-pre-wrap text-center`} layout={isMotionOn}>
      {getClozeSegments(value, clozeNumber, side).map(({ text, isDeletion }, i) => (
        <span key={i} data-cloze={isDeletion || undefined}>
          {text}
        </span>
      ))}
    </motion.div>
  );
}

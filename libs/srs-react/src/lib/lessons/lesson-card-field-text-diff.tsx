import type { TypedAnswerSettings } from "@koloda/app";
import { diffTypedAnswer } from "@koloda/srs";
import type { TypedAnswerSegment } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { tv } from "tailwind-variants";

const textDiffText = tv({
  variants: {
    type: {
      success: "text-success",
      error: "text-error",
      marked: "",
    },
  },
});

// WHY: each mark has its own decoration, so the three kinds read apart without color
// (LESSON-SESSION.md §Field Operations).
const textDiffMark = tv({
  base: "text-error",
  variants: {
    kind: {
      wrong: "underline decoration-2",
      extra: "line-through decoration-2",
      missing: "no-underline bg-lesson-diff-missing",
    },
  },
});

const textDiffEmpty = "text-level-3 italic";

type LessonCardFieldTextDiffProps = {
  userValue: string;
  correctValue: string;
  options: TypedAnswerSettings;
};

// INVARIANT: `u`, `del`, and `ins` carry wrong, extra, and missing to assistive technology as well as to the eye.
function TextDiffSegment({ text, kind }: TypedAnswerSegment) {
  if (kind === "same") return text;
  if (kind === "wrong") return <u className={textDiffMark({ kind })}>{text}</u>;
  if (kind === "extra") return <del className={textDiffMark({ kind })}>{text}</del>;
  return <ins className={textDiffMark({ kind })}>{text}</ins>;
}

export function LessonCardFieldTextDiff({ userValue, correctValue, options }: LessonCardFieldTextDiffProps) {
  const { _ } = useLingui();
  const { isMatch, segments } = diffTypedAnswer(userValue, correctValue, options);
  const isMarked = !isMatch && options.diff !== "off";
  const empty = <span className={textDiffEmpty}>{_(msg`lesson.typed-answer.empty`)}</span>;

  return (
    <div className="flex flex-col gap-4">
      <span className={textDiffText({ type: isMatch ? "success" : isMarked ? "marked" : "error" })}>
        {!userValue.trim()
          ? empty
          : isMarked
            ? segments.map((segment, index) => <TextDiffSegment key={index} {...segment} />)
            : userValue.trim()}
      </span>
      {!isMatch && <span>{correctValue.trim() ? correctValue : empty}</span>}
    </div>
  );
}

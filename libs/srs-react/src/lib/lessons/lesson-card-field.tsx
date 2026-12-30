import type { LessonTemplateLayoutItem } from "@koloda/srs";
import { LayoutGroup } from "motion/react";
import { tv } from "tailwind-variants";
import { LessonCardFieldCloze } from "./lesson-card-field-cloze";
import { fieldTypeComponents } from "./lesson-card-field-types";
import { isLessonLayoutItemShown } from "./lesson-reducer";
import type { LessonContent } from "./lesson-reducer";

const lessonCardContentField = tv({
  base: "flex flex-col w-full prose wd:prose-xl",
  variants: {
    isHiddenUntilSubmit: {
      true: "opacity-0 data-is-submitted:opacity-100 animate-opacity",
    },
  },
});

export type LessonCardFieldProps = {
  params: LessonTemplateLayoutItem;
  content: LessonContent | null | undefined;
  onFormChange: (key: string, value: string) => void;
  onSubmit: () => void;
};

export function LessonCardField({ params, content, onFormChange, onSubmit }: LessonCardFieldProps) {
  const { field, operation } = params;
  if (!field || !content || !isLessonLayoutItemShown(params, content.card)) return null;

  if (operation === "cloze") {
    return (
      <div className={lessonCardContentField()}>
        <LessonCardFieldCloze
          value={content.card.content[field.id]?.text ?? ""}
          type={field.type}
          clozeNumber={content.card.clozeNumber}
          isSubmitted={content.form.isSubmitted}
        />
      </div>
    );
  }

  // WHY: a markdown field has no typing input, so a "type" item on it hides its value until submit,
  // like reveal (LESSON-SESSION.md §Field Operations).
  const isHiddenUntilSubmit = operation === "reveal" || (operation === "type" && field.type !== "text");
  const actualValue = content.card.content[field.id]?.text || "";
  const userValue = content.form.data[field.id] || "";
  const FieldComponent = fieldTypeComponents[field.type];

  return (
    <LayoutGroup>
      <div
        className={lessonCardContentField({ isHiddenUntilSubmit })}
        data-is-submitted={content.form.isSubmitted || undefined}
        // WHY: transparency alone leaves the answer to screen readers, selection, and find-in-page.
        inert={isHiddenUntilSubmit && !content.form.isSubmitted}
      >
        <FieldComponent
          value={actualValue}
          operation={operation}
          fieldId={field.id}
          fieldTitle={field.title}
          userValue={userValue}
          isSubmitted={content.form.isSubmitted}
          isFirstInput={field.id === content.form.firstInputFieldId}
          onFormChange={(val) => onFormChange(field.id, val)}
          onSubmit={onSubmit}
        />
      </div>
    </LayoutGroup>
  );
}

import type { Deck, LessonType } from "@koloda/srs";
import { Button } from "@koloda/ui";
import { useSetAtom } from "jotai";
import { tv } from "tailwind-variants";
import { lessonAtom } from "./lesson-actions";

const lessonBadge = [
  "group flex items-center w-full h-full px-1 max-wd:py-2 text-left hover:bg-button-hover",
  "cursor-pointer disabled:cursor-default no-focus-ring",
].join(" ");

const lessonBadgeContent = tv({
  base: [
    "w-full px-1 rounded-sm max-wd:text-center group-focus-ring",
    "numbers-text leading-6 group-disabled:text-level-4",
  ],
  variants: {
    type: {
      untouched: "text-lesson-type-blue",
      learn: "text-lesson-type-red",
      review: "text-lesson-type-green",
      total: "",
    },
  },
});

type LessonBadgeProps = {
  type: LessonType;
  value: string | null;
  deckId: Deck["id"] | null;
};

export function LessonBadge({ type, value, deckId }: LessonBadgeProps) {
  const setLesson = useSetAtom(lessonAtom);
  const isDisabled = !Number(value);

  return (
    <Button
      className={lessonBadge}
      isDisabled={isDisabled}
      onClick={() => {
        if (Number(value)) setLesson({ type, deckId });
      }}
    >
      <span className={lessonBadgeContent({ type })}>{isDisabled ? "0" : value}</span>
    </Button>
  );
}

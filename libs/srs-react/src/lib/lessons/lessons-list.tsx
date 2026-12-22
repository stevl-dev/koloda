import type { LessonType, LessonsResult } from "@koloda/srs";
import { LESSON_TYPE_LABELS } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import { tv } from "tailwind-variants";
import { collapsedDecksAtom } from "../decks/deck-tree-list";
import { LessonBadge } from "./lesson-badge";
import { toLessonTreeRows } from "./lessons-table";
import { LessonsDeckTitle } from "./lessons-table-cell";

// WHY: a collapse toggle pads itself, so a title with one leaves the row's padding to it.
const listTitle = tv({
  base: "flex flex-row items-center break-all",
  variants: { hasToggle: { true: "", false: "px-2" } },
});

type LessonsListProps = { data: LessonsResult };

export function LessonsList({ data }: LessonsListProps) {
  const { _ } = useLingui();
  const collapsedIds = useAtomValue(collapsedDecksAtom);
  const rows = toLessonTreeRows(data, new Set(collapsedIds));

  return (
    <div className="my-2">
      <div className="sticky top-0 flex flex-row p-2 border-b-2 border-main bg-level-1">
        {(["untouched", "learn", "review", "total"] as const).map((type) => (
          <div className="w-1/4 text-center text-table-head font-semibold" key={type}>
            {_(LESSON_TYPE_LABELS[type])}
          </div>
        ))}
      </div>
      {rows.map((deck) => (
        <div className="flex flex-col pt-3 border-b-2 border-main" key={deck.id ?? "all"}>
          {deck.title ? (
            <div className={listTitle({ hasToggle: deck.hasChildren })}>
              <LessonsDeckTitle row={deck} title={deck.title} />
            </div>
          ) : (
            <div className="px-2 text-level-4 font-semibold">{_(msg`lessons.table.columns.title.all`)}</div>
          )}
          <div className="flex">
            {(["untouched", "learn", "review", "total"] as const).map((type) => (
              <LessonBadge type={type as LessonType} value={`${deck[type]}`} deckId={deck.id} key={type} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

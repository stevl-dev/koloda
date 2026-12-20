import type { LessonTableRow, LessonType } from "@koloda/srs";
import { Button, Table } from "@koloda/ui";
import { useSetAtom } from "jotai";
import { DeckDepthDots } from "../decks/deck-depth-dots";
import { collapsedDecksAtom } from "../decks/deck-tree-list";
import { DeckTreeChevron } from "../decks/deck-tree-toggle";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { LessonBadge } from "./lesson-badge";

// WHY: the overview's tree rows carry these; the cell also renders plain rows, which have none.
type TreeFields = { depth: number; hasChildren: boolean; isCollapsed: boolean };

type LessonTableCellProps = {
  cell: {
    column: { id: string };
    row: { original: LessonTableRow & Partial<TreeFields> };
    getValue: () => unknown;
  };
};

export function LessonsTableCell({ cell }: LessonTableCellProps) {
  const { _ } = useLingui();
  const {
    column: { id },
    row: { original },
  } = cell;
  const value = cell.getValue();

  if (id === "title") {
    return value === null ? (
      <Table.CellContent variants={{ type: "head" }}>{_(msg`lessons.table.columns.title.all`)}</Table.CellContent>
    ) : (
      <LessonsTitleCell row={original} title={String(value ?? "")} />
    );
  }

  return (
    <Table.CellContent variants={{ paddings: "none", size: "full", class: "overflow-visible" }}>
      <LessonBadge type={id as LessonType} value={value == null ? null : String(value)} deckId={original.id} />
    </Table.CellContent>
  );
}

// WHY: like a lesson badge, an unstyled `Button` that fills its cell, with the ring drawn on its content.
const titleToggle = [
  "group flex flex-row items-center w-full py-1 px-2 text-start",
  "hover:bg-button-hover cursor-pointer no-focus-ring animate-colors",
].join(" ");

// WHY: faded until the cell is hovered or has keyboard focus, so the chevrons do not crowd the titles.
const titleChevron = [
  "flex items-center justify-center size-6 ms-1 shrink-0",
  "opacity-50 group-hover:opacity-100 group-data-focus-visible:opacity-100 animate-opacity",
].join(" ");

type LessonsTitleCellProps = LessonsDeckTitleProps;

function LessonsTitleCell(props: LessonsTitleCellProps) {
  if (!props.row.hasChildren) {
    return (
      <Table.CellContent variants={{ class: "flex flex-row items-center" }}>
        <LessonsDeckTitle {...props} />
      </Table.CellContent>
    );
  }

  return (
    // WHY: the ring reaches past the button's vertical padding; like a lesson badge's cell, this one does not clip it.
    <Table.CellContent variants={{ paddings: "none", class: "overflow-visible" }}>
      <LessonsDeckTitle {...props} />
    </Table.CellContent>
  );
}

type LessonsDeckTitleProps = { row: { id: string | null } & Partial<TreeFields>; title: string };

/**
 * A deck's title after one dot per level below the top, for the overview's table and its narrow list. A deck with
 * subdecks is a button that collapses them, named by its title, with a chevron after the title.
 */
export function LessonsDeckTitle({ row, title }: LessonsDeckTitleProps) {
  const setCollapsedIds = useSetAtom(collapsedDecksAtom);
  const { id, depth = 0, hasChildren = false, isCollapsed = false } = row;
  const toggle = () => {
    if (!id) return;
    setCollapsedIds((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));
  };

  if (!hasChildren) {
    return (
      <>
        <DeckDepthDots depth={depth} />
        <span className="flex-1 min-w-0">{title}</span>
      </>
    );
  }

  return (
    <Button className={titleToggle} aria-expanded={!isCollapsed} onPress={toggle}>
      <span className="flex flex-row flex-1 items-center min-w-0 rounded-sm group-focus-ring">
        <DeckDepthDots depth={depth} />
        <span className="flex-1 min-w-0">{title}</span>
        <span className={titleChevron}>
          <DeckTreeChevron isExpanded={!isCollapsed} />
        </span>
      </span>
    </Button>
  );
}

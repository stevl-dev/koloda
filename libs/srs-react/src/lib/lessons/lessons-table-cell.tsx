import type { LessonTableRow, LessonType } from "@koloda/srs";
import { Table } from "@koloda/ui";
import { useSetAtom } from "jotai";
import { DECK_INDENT_REM, collapsedDecksAtom } from "../decks/deck-tree-list";
import { DeckTreeToggle, DeckTreeToggleSpacer } from "../decks/deck-tree-toggle";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { LessonBadge } from "./lesson-badge";

// WHY: the overview's tree rows carry these; the cell also renders plain rows, which have none.
type TreeFields = { depth: number; hasChildren: boolean; isCollapsed: boolean; hasToggles: boolean };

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

type LessonsTitleCellProps = { row: { id: string | null } & Partial<TreeFields>; title: string };

/** A deck's title at its depth in the tree, with the toggle that collapses its subdecks. */
function LessonsTitleCell({ row, title }: LessonsTitleCellProps) {
  const setCollapsedIds = useSetAtom(collapsedDecksAtom);
  const { id, depth = 0, hasChildren = false, isCollapsed = false, hasToggles = false } = row;
  const toggle = () => {
    if (!id) return;
    setCollapsedIds((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));
  };

  return (
    <Table.CellContent variants={{ class: "flex flex-row items-center gap-1" }}>
      <span aria-hidden="true" className="shrink-0" style={{ width: `${depth * DECK_INDENT_REM}rem` }} />
      {hasChildren ? <DeckTreeToggle title={title} isCollapsed={isCollapsed} onToggle={toggle} /> : null}
      {hasToggles && !hasChildren ? <DeckTreeToggleSpacer /> : null}
      <span className="min-w-0">{title}</span>
    </Table.CellContent>
  );
}

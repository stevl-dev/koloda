import type { LessonTableRow, LessonsResult } from "@koloda/srs";
import { buildDeckTree, deckTreeRows, LESSON_TYPE_LABELS } from "@koloda/srs";
import { Table } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { SortingState } from "@tanstack/react-table";
import { useAtom } from "jotai";
import { useMemo, useState } from "react";
import { collapsedDecksAtom } from "../decks/deck-tree-list";
import { LessonsTableCell } from "./lessons-table-cell";
import { createLessonsColumnHelper, useLessonsTable } from "./lessons-table-hook";

/**
 * A row of the overview: the all-decks row first, then each deck at its depth in the tree. `hasToggles` says the list
 * has a toggle column, so a deck without subdecks keeps its place in it.
 */
export type LessonTreeRow = LessonTableRow & {
  depth: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  hasToggles: boolean;
};

/**
 * The overview's rows: the all-decks row, then the decks as a tree with the subdecks of `collapsedIds` left out. With
 * `collapsedIds` null, every deck flat, for a sort by column to order.
 */
export function toLessonTreeRows(
  { total, decks }: LessonsResult,
  collapsedIds: ReadonlySet<string> | null,
): LessonTreeRow[] {
  const flat = { depth: 0, hasChildren: false, isCollapsed: false, hasToggles: false };
  // WHY: LessonsTable pins row "0"; the all-decks row must stay first.
  const all = { id: null, title: null, ...total, ...flat };
  if (!collapsedIds) return [all, ...decks.map((deck) => ({ ...deck, ...flat }))];
  const rows = deckTreeRows(buildDeckTree(decks), collapsedIds);
  const hasToggles = rows.some((row) => row.hasChildren);
  return [
    all,
    ...rows.map(({ deck, depth, hasChildren, isCollapsed }) => ({
      ...deck,
      depth,
      hasChildren,
      isCollapsed,
      hasToggles,
    })),
  ];
}

const columnHelper = createLessonsColumnHelper<LessonTreeRow>();
const AMOUNT_WIDTH = 6;
const TITLE_WIDTH = 180 / 4 - AMOUNT_WIDTH * 4;

type LessonsTableProps = { data: LessonsResult };

export function LessonsTable({ data }: LessonsTableProps) {
  const { _ } = useLingui();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [collapsedIds] = useAtom(collapsedDecksAtom);
  // WHY: a sort by column orders decks across levels, which a tree cannot show; sorted rows are flat instead.
  const rows = useMemo(
    () => toLessonTreeRows(data, sorting.length ? null : new Set(collapsedIds)),
    [data, sorting, collapsedIds],
  );
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("title", {
          header: _(msg`lessons.table.columns.title`),
          size: TITLE_WIDTH,
          cell: (cell) => <LessonsTableCell cell={cell} />,
        }),
        columnHelper.accessor("untouched", {
          header: _(LESSON_TYPE_LABELS.untouched),
          size: AMOUNT_WIDTH,
          minSize: AMOUNT_WIDTH,
          cell: (cell) => <LessonsTableCell cell={cell} />,
        }),
        columnHelper.accessor("learn", {
          header: _(LESSON_TYPE_LABELS.learn),
          size: AMOUNT_WIDTH,
          minSize: AMOUNT_WIDTH,
          cell: (cell) => <LessonsTableCell cell={cell} />,
        }),
        columnHelper.accessor("review", {
          header: _(LESSON_TYPE_LABELS.review),
          size: AMOUNT_WIDTH,
          minSize: AMOUNT_WIDTH,
          cell: (cell) => <LessonsTableCell cell={cell} />,
        }),
        columnHelper.accessor("total", {
          header: _(LESSON_TYPE_LABELS.total),
          size: AMOUNT_WIDTH,
          minSize: AMOUNT_WIDTH,
          cell: (cell) => <LessonsTableCell cell={cell} />,
        }),
      ]),
    [_],
  );

  const table = useLessonsTable({
    columns,
    data: rows,
    state: { sorting, rowPinning: { top: ["0"], bottom: [] } },
    onSortingChange: setSorting,
  });

  return (
    <Table.Root>
      <Table.Head table={table} />
      <Table.Body table={table} />
    </Table.Root>
  );
}

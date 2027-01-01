import { queriesAtom } from "@koloda/core-react";
import type { Card, Deck, Template } from "@koloda/srs";
import { QueryError, SearchField, Table } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnVisibilityState, RowSelectionState } from "@tanstack/react-table";
import { useAtomValue } from "jotai";
import { AnimatePresence } from "motion/react";
import type { ComponentProps } from "react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  cardFieldText,
  cardLayoutChoices,
  cardLayoutTitle,
  cardMatchesDueFilter,
  cardMatchesTagFilter,
  cardTagChoices,
} from "./card-rules";
import { AttachmentKindsContext, useAttachmentKinds } from "./cards-table-attachments";
import type { CardDueFilter } from "./card-rules";
import { CardsTableCell } from "./cards-table-cell";
import { CardsTableColumnsVisibility } from "./cards-table-columns-visibility";
import { CardsTableFilters, keepOfferedFilters } from "./cards-table-filters";
import { CardsTableHeaderSelect } from "./cards-table-header-select";
import { createCardsColumnHelper, useCardsTable } from "./cards-table-hook";
import { CardsTableSelectionControls } from "./cards-table-selection-controls";
import { getCardsTableContentColumns } from "./cards-table-utility";
import { useCardsTemplates } from "./use-cards-templates";

const PAGE_SIZES = [15, 20, 25];

const CONTENT_COLUMN_PREFIX = "content.field.";

const columnHelper = createCardsColumnHelper<Card>();

// WHY: flexRender renders a column's `cell` as a component, so its identity is the cell's component type.
// The columns rebuild when the templates refetch, which every card save does; an inline arrow there would remount
// every cell and close the dialog open in it, such as the card editor.
function renderCell(cell: ComponentProps<typeof CardsTableCell>["cell"]) {
  return <CardsTableCell cell={cell} />;
}

type CardState = NonNullable<Card["state"]>;

// INVARIANT: a scheduling column reads `undefined` when it has no value: the cell shows a dash, and `sortUndefined`
// keeps the row last in both directions. An untouched card has none, nor do the review columns until totals load.
const SCHEDULING_COLUMN = { enableGlobalFilter: false, sortUndefined: "last", size: 10 } as const;

type CardsTableProps = {
  deckId: Deck["id"];
  /** Also lists the cards of every deck below `deckId`, with a column for each card's deck. */
  withSubdecks?: boolean;
  controlsNode: HTMLDivElement | null;
};

export function CardsTable({ deckId, withSubdecks = false, controlsNode }: CardsTableProps) {
  const { _ } = useLingui();
  const { getCardsQuery, getCardReviewTotalsQuery, getDeckQuery, getDecksQuery } = useAtomValue(queriesAtom);
  const scope = withSubdecks ? { deckId, withSubdecks } : { deckId };
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZES[0] });
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({
    lapses: false,
    reviews: false,
    difficulty: false,
    stability: false,
    interval: false,
    time: false,
    averageTime: false,
    templateId: false,
    layoutId: false,
    isSuspended: false,
    createdAt: false,
    updatedAt: false,
    tags: false,
  });
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [filters, setFilters] = useState({
    state: [] as CardState[],
    dueAt: { isOverdue: false, isNotDue: false },
    isSuspended: [] as boolean[],
    templateIds: [] as Template["id"][],
    layoutIds: [] as string[],
    tags: [] as string[],
  });
  const [searchValue, setSearchValue] = useState("");
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const { data: cards = [] } = useQuery(getCardsQuery(scope));
  const { data: deck } = useQuery(getDeckQuery(deckId));
  const { data: reviewTotals } = useQuery(getCardReviewTotalsQuery(scope));
  const { data: decks } = useQuery({ ...getDecksQuery(), enabled: withSubdecks });
  const deckTitles = useMemo(() => new Map(decks?.map(({ id, title }) => [id, title])), [decks]);
  const reviewTotalsByCard = useMemo(
    () => reviewTotals && new Map(reviewTotals.map((totals) => [totals.cardId, totals])),
    [reviewTotals],
  );
  const { templates, templateMapRef, isReady, templateError, refetchTemplates } = useCardsTemplates(
    cards,
    deck?.templateId,
  );

  const layoutChoices = useMemo(() => cardLayoutChoices(templates), [templates]);
  const tagChoices = useMemo(() => cardTagChoices(cards), [cards]);
  const hasLayouts = layoutChoices.length > 0;
  const choices = useMemo(
    () => ({ templates, layouts: layoutChoices, tags: tagChoices }),
    [templates, layoutChoices, tagChoices],
  );
  const offeredFilters = useMemo(() => keepOfferedFilters(filters, choices), [filters, choices]);

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.display({
          id: "select",
          header: ({ table }) => <CardsTableHeaderSelect table={table} />,
          size: 2,
          minSize: 2,
          enableHiding: false,
          enableSorting: false,
          cell: renderCell,
        }),
        ...getCardsTableContentColumns(templates).map((field) =>
          columnHelper.accessor(
            // WHY: search and sort read this value, so they match what the cell shows.
            (row) => cardFieldText(row, templateMapRef.current.get(row.templateId), field.index),
            {
              id: `${CONTENT_COLUMN_PREFIX}${field.index}`,
              header: field.header,
              cell: renderCell,
            },
          ),
        ),
        // WHY: only a list with subdecks mixes decks, so only it names each card's deck.
        ...(withSubdecks
          ? [
              columnHelper.accessor((card) => deckTitles.get(card.deckId) ?? "", {
                id: "deck",
                header: _(msg`cards.table.columns.deck`),
                enableHiding: false,
                // WHY: search matches the card content only (CARDS-TABLE.md §Sorting and Search).
                enableGlobalFilter: false,
                size: 14,
                cell: renderCell,
              }),
            ]
          : []),
        // WHY: only a template with several layouts or a cloze one needs its cards named (CARDS-TABLE.md §Columns).
        ...(hasLayouts
          ? [
              columnHelper.accessor((card) => cardLayoutTitle(card, templateMapRef.current.get(card.templateId)), {
                id: "layout",
                header: _(msg`cards.table.columns.layout`),
                enableGlobalFilter: false,
                size: 10,
                cell: renderCell,
              }),
            ]
          : []),
        columnHelper.accessor("state", {
          header: _(msg`cards.table.columns.state`),
          enableGlobalFilter: false,
          filterFn: (row, columnId, filterValue: CardState[]) =>
            filterValue.length === 0 || filterValue.includes(row.getValue(columnId)),
          size: 8,
          cell: renderCell,
        }),
        columnHelper.accessor("dueAt", {
          header: _(msg`cards.table.columns.due-at`),
          enableGlobalFilter: false,
          filterFn: (row, columnId, filterValue: CardDueFilter) =>
            cardMatchesDueFilter(row.getValue<Card["dueAt"]>(columnId), filterValue, new Date()),
          size: 14,
          cell: renderCell,
        }),
        columnHelper.accessor((card) => (card.state ? card.lapses : undefined), {
          id: "lapses",
          header: _(msg`cards.table.columns.lapses`),
          ...SCHEDULING_COLUMN,
          cell: renderCell,
        }),
        columnHelper.accessor(
          (card) => (card.state && reviewTotalsByCard ? (reviewTotalsByCard.get(card.id)?.count ?? 0) : undefined),
          { id: "reviews", header: _(msg`cards.table.columns.reviews`), ...SCHEDULING_COLUMN, cell: renderCell },
        ),
        columnHelper.accessor((card) => (card.state ? card.difficulty : undefined), {
          id: "difficulty",
          header: _(msg`cards.table.columns.difficulty`),
          ...SCHEDULING_COLUMN,
          cell: renderCell,
        }),
        columnHelper.accessor((card) => (card.state ? card.stability : undefined), {
          id: "stability",
          header: _(msg`cards.table.columns.stability`),
          ...SCHEDULING_COLUMN,
          cell: renderCell,
        }),
        columnHelper.accessor(
          ({ state, dueAt, lastReviewedAt }) =>
            state && dueAt && lastReviewedAt ? Math.max(0, dueAt.getTime() - lastReviewedAt.getTime()) : undefined,
          { id: "interval", header: _(msg`cards.table.columns.interval`), ...SCHEDULING_COLUMN, cell: renderCell },
        ),
        columnHelper.accessor(
          (card) => (card.state && reviewTotalsByCard ? (reviewTotalsByCard.get(card.id)?.time ?? 0) : undefined),
          { id: "time", header: _(msg`cards.table.columns.time`), ...SCHEDULING_COLUMN, cell: renderCell },
        ),
        columnHelper.accessor(
          (card) => {
            const totals = card.state ? reviewTotalsByCard?.get(card.id) : undefined;
            return totals ? totals.time / totals.count : undefined;
          },
          {
            id: "averageTime",
            header: _(msg`cards.table.columns.average-time`),
            ...SCHEDULING_COLUMN,
            cell: renderCell,
          },
        ),
        // WHY: the template filter is a column filter so selection treats it like the others:
        // hidden rows stay selected but drop out of the count and the bulk delete.
        columnHelper.accessor("templateId", {
          enableHiding: false,
          enableGlobalFilter: false,
          enableSorting: false,
          filterFn: (row, columnId, filterValue: Template["id"][]) =>
            filterValue.length === 0 || filterValue.includes(row.getValue(columnId)),
        }),
        columnHelper.accessor("layoutId", {
          enableHiding: false,
          enableGlobalFilter: false,
          enableSorting: false,
          filterFn: (row, columnId, filterValue: string[]) =>
            filterValue.length === 0 || filterValue.includes(row.getValue(columnId)),
        }),
        // WHY: the State column shows the mark; this column only filters.
        columnHelper.accessor("isSuspended", {
          enableHiding: false,
          enableGlobalFilter: false,
          enableSorting: false,
          filterFn: (row, columnId, filterValue: boolean[]) =>
            filterValue.length === 0 || filterValue.includes(row.getValue(columnId)),
        }),
        columnHelper.accessor("createdAt", {
          header: _(msg`cards.table.columns.created-at`),
          enableGlobalFilter: false,
          size: 14,
          cell: renderCell,
        }),
        columnHelper.accessor("updatedAt", {
          header: _(msg`cards.table.columns.updated-at`),
          enableGlobalFilter: false,
          size: 14,
          cell: renderCell,
        }),
        // WHY: sort reads the text the cell shows; search leaves tags out (CARDS-TABLE.md §Sorting and Search).
        columnHelper.accessor((card) => card.tags.join(" "), {
          id: "tags",
          header: _(msg`cards.table.columns.tags`),
          enableGlobalFilter: false,
          filterFn: (row, _columnId, filterValue: string[]) => cardMatchesTagFilter(row.original.tags, filterValue),
          size: 14,
          cell: renderCell,
        }),
        columnHelper.display({
          id: "preview",
          header: "",
          enableHiding: false,
          enableGlobalFilter: false,
          minSize: 4,
          size: 4,
          cell: renderCell,
        }),
        columnHelper.display({
          id: "edit",
          header: "",
          enableHiding: false,
          enableGlobalFilter: false,
          minSize: 4,
          size: 4,
          cell: renderCell,
        }),
        columnHelper.display({
          id: "delete",
          header: "",
          enableHiding: false,
          enableGlobalFilter: false,
          minSize: 4,
          size: 4,
          cell: renderCell,
        }),
      ]),
    [_, templates, templateMapRef, reviewTotalsByCard, withSubdecks, deckTitles, hasLayouts],
  );

  const table = useCardsTable({
    columns,
    data: cards,
    getRowId: (row) => row.id,
    state: {
      pagination,
      columnVisibility,
      columnOrder,
      columnFilters: [
        { id: "state", value: offeredFilters.state },
        { id: "dueAt", value: offeredFilters.dueAt },
        { id: "isSuspended", value: offeredFilters.isSuspended },
        { id: "templateId", value: offeredFilters.templateIds },
        { id: "layoutId", value: offeredFilters.layoutIds },
        { id: "tags", value: offeredFilters.tags },
      ],
      rowSelection,
    },
    onPaginationChange: setPagination,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onRowSelectionChange: setRowSelection,
    globalFilterFn: "includesString",
    defaultColumn: {
      minSize: 32,
      maxSize: 1024,
    },
  });

  // WHY: `autoResetPageIndex` is off (cardsTableOptions), so the table keeps the page across refetches.
  // A shorter list (delete, refetch) would leave it past the last page, empty with no page buttons.
  const lastPageIndex = Math.max(0, table.getPageCount() - 1);
  if (pagination.pageIndex > lastPageIndex) setPagination({ ...pagination, pageIndex: lastPageIndex });

  // WHY: an edit starts from the offered filters, so it also drops the values whose choice went away.
  const updateFilters: typeof setFilters = (value) => {
    setFilters((prev) => (typeof value === "function" ? value(keepOfferedFilters(prev, choices)) : value));
    table.setPageIndex(0);
  };

  const updateSearch = (value: string) => {
    setSearchValue(value);
    table.setGlobalFilter(value);
    table.setPageIndex(0);
  };

  const selectedCards = table.getFilteredSelectedRowModel().rows.map((row) => row.original);
  const attachmentKinds = useAttachmentKinds(
    table.getRowModel().rows.flatMap((row) =>
      row
        .getVisibleCells()
        .filter((cell) => cell.column.id.startsWith(CONTENT_COLUMN_PREFIX))
        .map((cell) => cell.getValue<string>()),
    ),
  );

  if (templateError && !isReady) return <QueryError error={templateError} onRetry={refetchTemplates} />;
  if (!isReady) return null;

  return (
    <>
      {controlsNode &&
        createPortal(
          <div className="grow flex flex-row items-center gap-4">
            <CardsTableFilters
              filters={offeredFilters}
              setFilters={updateFilters}
              templates={templates}
              layouts={layoutChoices}
              tags={tagChoices}
            />
            <CardsTableColumnsVisibility
              columns={table.getAllColumns()}
              onColumnVisibilityChange={(columnId, isVisible) => table.getColumn(columnId)?.toggleVisibility(isVisible)}
              onColumnOrderChange={(newOrder) => setColumnOrder(newOrder)}
            />
            <div className="grow" />
            <SearchField
              aria-label={_(msg`cards-table.search.label`)}
              value={searchValue}
              onChange={(value) => updateSearch(value as string)}
              onKeyDown={(e) => e.continuePropagation()}
            >
              <SearchField.Group>
                <SearchField.Icon />
                <SearchField.Input placeholder={_(msg`cards-table.search.placeholder`)} />
                <SearchField.ClearButton isHidden={!searchValue} onClick={() => updateSearch("")} />
              </SearchField.Group>
            </SearchField>
          </div>,
          controlsNode,
        )}
      <div className="flex flex-col gap-4">
        <AttachmentKindsContext.Provider value={attachmentKinds}>
          <Table.Root>
            <Table.Head table={table} />
            <Table.Body table={table} />
          </Table.Root>
        </AttachmentKindsContext.Provider>
        <Table.Pagination table={table} pageSizes={PAGE_SIZES} />
        <AnimatePresence>
          {selectedCards.length > 0 && (
            <CardsTableSelectionControls selectedCards={selectedCards} onClearSelection={() => setRowSelection({})} />
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

import type { GeneratedCard } from "@koloda/ai";
import type { Deck, Template, TemplateFields } from "@koloda/srs";
import { Table, createSelectionColumnHelper, useSelectionTable } from "@koloda/ui";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { AssistantCardsTableSelectCell } from "./assistant-cards-table-select-cell";
import { AssistantCardsTableSelectHeader } from "./assistant-cards-table-select-header";
import { useAddProposedCards } from "./use-proposed-cards";
import type { CardStatus } from "../state/conversation-types";

export type CardWithStatus = GeneratedCard & { status: CardStatus };

const columnHelper = createSelectionColumnHelper<CardWithStatus>();

type UseAssistantCardsTableOptions = {
  runId: string;
  cards: GeneratedCard[];
  cardStatuses: Record<number, CardStatus>;
  templateFields: TemplateFields;
  deckId: Deck["id"] | null;
  templateId: Template["id"] | undefined;
  isSelectionEnabled?: boolean;
};

export function useAssistantCardsTable(options: UseAssistantCardsTableOptions) {
  const { runId, cards, cardStatuses, templateFields, deckId, templateId, isSelectionEnabled = true } = options;
  const { isAdding, addCards } = useAddProposedCards({ runId, cards, deckId, templateId });

  const cardsWithStatus: CardWithStatus[] = useMemo(
    () => cards.map((card, index) => ({ ...card, status: cardStatuses[index] ?? "idle" })),
    [cards, cardStatuses],
  );

  const columns = useMemo(() => {
    const fieldColumns = templateFields.map((field) =>
      columnHelper.accessor((row) => row.content[field.id]?.text || "", {
        id: field.id.toString(),
        header: field.title,
        cell: (cell) => (
          <Table.CellContent variants={{ class: "truncate" }}>{String(cell.getValue() ?? "")}</Table.CellContent>
        ),
        size: 16,
        minSize: 8,
      }),
    );

    if (!isSelectionEnabled) return columnHelper.columns(fieldColumns);

    const selectionColumn = columnHelper.display({
      id: "select",
      header: ({ table }) => <AssistantCardsTableSelectHeader table={table} />,
      cell: ({ row }) => <AssistantCardsTableSelectCell row={row} />,
      size: 2,
      minSize: 2,
      enableSorting: false,
    });

    return columnHelper.columns([selectionColumn, ...fieldColumns]);
  }, [templateFields, isSelectionEnabled]);

  const table = useSelectionTable({
    data: cardsWithStatus,
    columns,
    getRowId: (_, index) => index.toString(),
    enableRowSelection: isSelectionEnabled ? (row) => row.original.status === "idle" : false,
    initialState: {
      // WHY: spec: all generated (idle) cards start selected. Restored success /
      // error / pending rows are not selectable and must not occupy the
      // selection map — TanStack v9 still reports them as selected, which
      // would enable Add and re-insert already persisted cards.
      rowSelection: Object.fromEntries(
        cards.flatMap((_, index) => ((cardStatuses[index] ?? "idle") === "idle" ? [[index.toString(), true]] : [])),
      ),
    },
    defaultColumn: {
      minSize: 8,
      size: 16,
      maxSize: 32,
    },
  });

  // WHY: spec (ASSISTANT-CARD-GENERATION.md): all rows start selected. Cards
  // appended by a second propose_cards arrive after mount, when tanstack has
  // already consumed `initialState` — select the new indices so the invariant
  // holds without touching rows the user already deselected.
  const seenCardCount = useRef(cards.length);
  useEffect(() => {
    if (!isSelectionEnabled) return;
    if (cards.length > seenCardCount.current) {
      for (const row of table.getRowModel().rows) {
        const index = Number(row.id);
        if (index >= seenCardCount.current && !row.getIsSelected() && row.getCanSelect()) {
          row.toggleSelected(true);
        }
      }
    }
    seenCardCount.current = cards.length;
  }, [cards.length, isSelectionEnabled, table]);

  const selectedRowModel = table.getSelectedRowModel();
  const selectedIndices = selectedRowModel.rows.filter((row) => row.original.status === "idle").map((row) => row.index);
  const hasSelection = selectedIndices.length > 0;

  const handleAddCards = useCallback(async () => {
    // WORKAROUND: Success rows are no longer selectable, and v9 deselect
    // keeps non-selectable rows unless deselectAll clears the whole map.
    if (await addCards(selectedIndices)) table.toggleAllRowsSelected(false, { deselectAll: true });
  }, [addCards, selectedIndices, table]);

  return { table, isAdding, hasSelection, handleAddCards };
}

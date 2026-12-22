import { useTimestampFormatter } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { Table } from "@koloda/ui";
import type { CardsTableFeatures } from "./cards-table-hook";
import type { CellContext } from "@tanstack/react-table";
import { isDate } from "date-fns";
import { CardState } from "./card-state";
import { CardsTableCellContent } from "./cards-table-cell-content";
import { CardsTableCellDeleteCard } from "./cards-table-cell-delete-card";
import { CardsTableCellEditCard } from "./cards-table-cell-edit-card";
import { CardsTableCellPreviewCard } from "./cards-table-cell-preview-card";
import { CardsTableCellScheduling, SCHEDULING_COLUMN_IDS } from "./cards-table-cell-scheduling";
import { CardsTableCellSelect } from "./cards-table-cell-select";

type CardsTableCellProps = { cell: CellContext<CardsTableFeatures, Card, any> };

export function CardsTableCell({ cell }: CardsTableCellProps) {
  const formatTimestamp = useTimestampFormatter();
  const {
    row: { original: card },
    column: { id },
  } = cell;
  const value = cell.getValue();
  const isDateValue = isDate(value);
  const isTimestampColumn = ["dueAt", "createdAt", "updatedAt"].includes(id);
  const formatted = isTimestampColumn && value ? formatTimestamp(value, "date") : value;

  if (id === "select") return <CardsTableCellSelect row={cell.row} />;
  if (id === "preview") return <CardsTableCellPreviewCard card={card} />;
  if (id === "edit") return <CardsTableCellEditCard card={card} />;
  if (id === "delete") return <CardsTableCellDeleteCard entryId={card.entryId} />;
  if (id.startsWith("content.field.")) return <CardsTableCellContent value={value} />;

  const schedulingColumnId = SCHEDULING_COLUMN_IDS.find((columnId) => columnId === id);
  if (schedulingColumnId) return <CardsTableCellScheduling columnId={schedulingColumnId} value={value} />;

  if (id === "deck" || id === "layout" || id === "tags") {
    // WHY: like a content cell, out of the flow and on one line, so a long deck or layout title, or many tags, neither
    // wrap nor widen the column.
    return (
      <Table.CellContent variants={{ size: "full", class: "flex items-center" }}>
        <span className="min-w-0 truncate">{String(value)}</span>
      </Table.CellContent>
    );
  }

  if (id === "state") {
    return (
      <Table.CellContent>
        <CardState value={value as number} />
      </Table.CellContent>
    );
  }

  return (
    <Table.CellContent variants={isDateValue ? { class: "text-level-4" } : undefined}>{formatted}</Table.CellContent>
  );
}

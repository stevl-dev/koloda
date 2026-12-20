import type { Card } from "@koloda/srs";
import { Checkbox, tableCellContent } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { CardsTableFeatures } from "./cards-table-hook";
import type { Row } from "@tanstack/react-table";

// WHY: a screen reader reads the whole label each time it reaches the box, so a long field is cut short, as the cell
// cuts it on screen.
const LABEL_FRONT_MAX_LENGTH = 64;

/** The field text on one line, at most `LABEL_FRONT_MAX_LENGTH` characters with the ellipsis, never splitting one. */
function shortenFront(text: string): string {
  const characters = Array.from(text.replace(/\s+/g, " ").trim());
  if (characters.length <= LABEL_FRONT_MAX_LENGTH) return characters.join("");
  return `${characters
    .slice(0, LABEL_FRONT_MAX_LENGTH - 1)
    .join("")
    .trimEnd()}…`;
}

export type CardsTableCellSelectProps = {
  row: Row<CardsTableFeatures, Card>;
};

export function CardsTableCellSelect({ row }: CardsTableCellSelectProps) {
  const { _ } = useLingui();
  const isSelected = row.getIsSelected();
  const isSelectable = row.getCanSelect();
  // WHY: the row's first field names the card, as the list shows it, so each checkbox is told apart by ear.
  const front = shortenFront(
    row
      .getAllCells()
      .find((cell) => cell.column.id.startsWith("content.field."))
      ?.getValue<string>() ?? "",
  );

  return (
    <div className={tableCellContent()}>
      <Checkbox
        isSelected={isSelected}
        isDisabled={!isSelectable}
        aria-label={front ? _(msg`cards-table.select.row ${front}`) : _(msg`cards-table.select.row-untitled`)}
        onChange={(selected) => {
          row.toggleSelected(selected);
        }}
      >
        <Checkbox.Indicator />
      </Checkbox>
    </div>
  );
}

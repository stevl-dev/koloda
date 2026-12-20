import type { Card } from "@koloda/srs";
import { Checkbox } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { CardsTableFeatures } from "./cards-table-hook";
import type { Table } from "@tanstack/react-table";

export type CardsTableHeaderSelectProps = {
  table: Table<CardsTableFeatures, Card>;
};

export function CardsTableHeaderSelect({ table }: CardsTableHeaderSelectProps) {
  const { _ } = useLingui();
  const isAllSelected = table.getIsAllPageRowsSelected();
  const isIndeterminate = table.getIsSomePageRowsSelected() && !isAllSelected;

  const handleChange = (isSelected: boolean) => {
    table.toggleAllPageRowsSelected(isSelected);
  };

  if (table.getRowModel().rows.length === 0) return null;

  return (
    <Checkbox
      isSelected={isAllSelected}
      isIndeterminate={isIndeterminate}
      onChange={handleChange}
      aria-label={_(msg`cards-table.select.page`)}
    >
      <Checkbox.Indicator />
    </Checkbox>
  );
}

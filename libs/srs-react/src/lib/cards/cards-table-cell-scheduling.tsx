import { dateFnsLocale } from "@koloda/app";
import { langAtom, useNumberFormatter } from "@koloda/core-react";
import { Table } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { formatDistanceStrict } from "date-fns";
import { useAtomValue } from "jotai";

const MINUTE_MS = 60_000;

export const SCHEDULING_COLUMN_IDS = [
  "lapses",
  "reviews",
  "difficulty",
  "stability",
  "interval",
  "time",
  "averageTime",
] as const;

type SchedulingColumnId = (typeof SCHEDULING_COLUMN_IDS)[number];

type CardsTableCellSchedulingProps = {
  columnId: SchedulingColumnId;
  value: number | undefined;
};

export function CardsTableCellScheduling({ columnId, value }: CardsTableCellSchedulingProps) {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const lang = useAtomValue(langAtom);

  if (value === undefined) return <Table.CellContent>—</Table.CellContent>;

  const text = (() => {
    switch (columnId) {
      case "difficulty":
      case "stability":
        return formatNumber(value, 2);
      // WHY: the value is the interval's length in ms; measured from 0 it reads as the lesson's grade buttons read.
      case "interval":
        return formatDistanceStrict(value, 0, { locale: dateFnsLocale(lang) });
      case "time": {
        const count = formatNumber(value / MINUTE_MS, 1);
        return _(msg`statistics.time.minutes ${count}`);
      }
      case "averageTime": {
        const count = formatNumber(value / 1000, 1);
        return _(msg`statistics.time.seconds ${count}`);
      }
      default:
        return formatNumber(value);
    }
  })();

  return <Table.CellContent>{text}</Table.CellContent>;
}

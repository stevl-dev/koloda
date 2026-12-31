import type { Card, SetCardsDueDateData } from "./cards";
import { getLearningDayStart } from "./reviews";

const DUE_DAYS_MAX = 36_500;
const DUE_DAYS_PATTERN = /^(\d+)(?:\s*[-–]\s*(\d+))?$/;

export type DueDays = { from: number; to: number };

/** Reads days from today, such as `7`, or a range of them, such as `3-10`; null when the text is neither. */
export function parseDueDays(text: string): DueDays | null {
  const match = DUE_DAYS_PATTERN.exec(text.trim());
  if (!match) return null;
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  return from <= to && to <= DUE_DAYS_MAX ? { from, to } : null;
}

export type SpreadDueDatesOptions = {
  ids: Card["id"][];
  days: DueDays;
  dayStartsAt: string;
  now: Date;
  random?: () => number;
};

/** Gives each card the start of a learning day drawn from the range, each day as likely as the others. */
export function spreadDueDates({
  ids,
  days: { from, to },
  dayStartsAt,
  now,
  random = Math.random,
}: SpreadDueDatesOptions): SetCardsDueDateData {
  return {
    cards: ids.map((id) => ({
      id,
      dueAt: getLearningDayStart(now, dayStartsAt, from + Math.floor(random() * (to - from + 1))),
    })),
  };
}

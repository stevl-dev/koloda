import { useTimestampFormatter } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";

export function useMessageTimestampLabel(timestamp: Date): string {
  const { _ } = useLingui();
  const formatTimestamp = useTimestampFormatter();
  const time = formatTimestamp(timestamp, "time");
  return isSameCalendarDay(timestamp, new Date())
    ? _(msg`ai.chat.message.timestamp.today ${time}`)
    : formatTimestamp(timestamp, "datetime");
}

function isSameCalendarDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

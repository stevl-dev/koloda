import { useMessageTimestampLabel } from "./use-message-timestamp-label";

export type MessageTimestampProps = {
  timestamp: Date;
};

export function MessageTimestamp({ timestamp }: MessageTimestampProps) {
  const label = useMessageTimestampLabel(timestamp);

  return (
    <time className="text-level-4 text-sm tabular-nums" dateTime={timestamp.toISOString()}>
      {label}
    </time>
  );
}

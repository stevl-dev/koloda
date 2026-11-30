import { useConversationListAgeLabel } from "./conversation-list-age";

export type ConversationListTimestampProps = {
  timestamp: Date;
  className?: string;
};

export function ConversationListTimestamp({ timestamp, className }: ConversationListTimestampProps) {
  const label = useConversationListAgeLabel(timestamp);

  return (
    <time className={className} dateTime={timestamp.toISOString()}>
      {label}
    </time>
  );
}

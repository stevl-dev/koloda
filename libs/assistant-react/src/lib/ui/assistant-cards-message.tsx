import type { GeneratedCard } from "@koloda/ai";
import { AIChatMessageLayout } from "@koloda/ai-react";
import type { Deck, Template, TemplateFields } from "@koloda/srs";
import { AssistantCardsTable } from "./assistant-cards-table";
import { useUnavailableWriteTarget } from "./use-proposed-cards";
import type { CardStatus } from "../state/conversation-types";

export type AssistantCardsMessageProps = {
  runId: string;
  cards: GeneratedCard[];
  cardStatuses: Record<number, CardStatus>;
  templateFields: TemplateFields | null;
  deckId: Deck["id"] | null;
  templateId: Template["id"] | undefined;
  canAdd: boolean;
  isGenerating: boolean;
};

export function AssistantCardsMessage({
  runId,
  cards,
  cardStatuses,
  templateFields,
  deckId,
  templateId,
  canAdd,
  isGenerating,
}: AssistantCardsMessageProps) {
  // WHY: §Card Display — if a write target is gone, keep the snapshot table and
  // mark it unavailable; Add would fail every card. A missing snapshot is a
  // different case (copy falls back to text); do not treat it as this marker.
  const unavailableTarget = useUnavailableWriteTarget(deckId, templateId);

  if (!templateFields) return null;

  return (
    <AIChatMessageLayout role="assistant">
      <AssistantCardsTable
        runId={runId}
        cards={cards}
        cardStatuses={cardStatuses}
        templateFields={templateFields}
        deckId={deckId}
        templateId={templateId}
        canAdd={canAdd}
        isGenerating={isGenerating}
        unavailableTarget={unavailableTarget}
      />
    </AIChatMessageLayout>
  );
}

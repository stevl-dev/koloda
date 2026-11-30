import type { GeneratedCard } from "@koloda/ai";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Deck, InsertCardsResponse, Template } from "@koloda/srs";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useCallback } from "react";
import { setAssistantCardStatusAtom } from "../state/conversation-actions";
import { conversationsAtom, currentConversationIdAtom } from "../state/conversation-store";
import type { CardStatus } from "../state/conversation-types";

export type UnavailableWriteTarget = "deck" | "template";

type UseAddProposedCardsOptions = {
  runId: string;
  cards: GeneratedCard[];
  deckId: Deck["id"] | null;
  templateId: Template["id"] | undefined;
};

export function useAddProposedCards({ runId, cards, deckId, templateId }: UseAddProposedCardsOptions) {
  const { addCardsMutation } = useAtomValue(queriesAtom);
  const mutation = useWriteMutation(addCardsMutation(), ["cards"]);
  const setCardStatus = useSetAtom(setAssistantCardStatusAtom);
  const conversationId = useAtomValue(currentConversationIdAtom);
  const store = useStore();

  // INVARIANT: true only once the deck answered for each card; a caller clears its selection then and keeps it
  // otherwise, so a failed request can be added again.
  const addCards = useCallback(
    async (indices: number[]): Promise<boolean> => {
      if (!conversationId || !deckId || !templateId) return false;
      const sent = indices.flatMap((index) => {
        const card = cards[index];
        return card ? [{ index, card }] : [];
      });
      if (sent.length === 0) return false;

      for (const { index } of sent) {
        setCardStatus({ conversationId, runId, index, status: "pending" });
      }

      // INVARIANT: retry reuses the run id and clears its cards, so a late result
      // writes a row only while the run still holds the very card that was sent.
      const settle = ({ index, card }: (typeof sent)[number], status: CardStatus) => {
        const run = store.get(conversationsAtom)[conversationId]?.runs[runId];
        if (run?.cards[index] !== card || run.cardStatuses[index] !== "pending") return;
        setCardStatus({ conversationId, runId, index, status });
      };

      // WHY: settle from the promise, not per-call `mutate` callbacks. TanStack
      // drops those once the caller unmounts (conversation switch, route change),
      // which left rows pending.
      let response: InsertCardsResponse;
      try {
        response = await mutation.mutateAsync(sent.map(({ card }) => ({ deckId, templateId, content: card.content })));
      } catch {
        // WHY: a request that never reached the host is transient, so its rows go
        // back to idle for another Add. Only a per-card host result is terminal (§Card Status).
        for (const entry of sent) settle(entry, "idle");
        return false;
      }
      for (const [i, entry] of sent.entries()) {
        settle(entry, response[i]?.error ? "error" : "success");
      }
      return true;
    },
    [conversationId, runId, cards, deckId, templateId, mutation, setCardStatus, store],
  );

  return { isAdding: mutation.isPending, addCards };
}

/**
 * The write target that no longer exists, deck first, the order the hosts report add errors in
 * (ASSISTANT-CARD-GENERATION.md §Card Display).
 */
export function useUnavailableWriteTarget(
  deckId: Deck["id"] | null,
  templateId: Template["id"] | undefined,
): UnavailableWriteTarget | undefined {
  const { getDeckQuery, getTemplateQuery } = useAtomValue(queriesAtom);
  const liveDeckQuery = useQuery({
    ...(deckId !== null
      ? getDeckQuery(deckId)
      : { queryKey: ["assistant", "live-deck", "none"] as const, queryFn: async () => null }),
    enabled: deckId !== null,
  });
  const liveTemplateQuery = useQuery({
    ...(templateId !== undefined
      ? getTemplateQuery(templateId)
      : { queryKey: ["assistant", "live-template", "none"] as const, queryFn: async () => null }),
    enabled: templateId !== undefined,
  });

  if (deckId !== null && liveDeckQuery.isSuccess && liveDeckQuery.data == null) return "deck";
  if (templateId !== undefined && liveTemplateQuery.isSuccess && liveTemplateQuery.data == null) return "template";
  return undefined;
}

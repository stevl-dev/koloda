import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { useMobileQueries } from "./queries-context";

// WHY: a file inserted into a card, or attached to a conversation, that is not saved yet has no use so far; the
// grace window keeps it until that card or conversation can be saved (MEDIA.md §Cleanup,
// ASSISTANT-CONVERSATIONS.md §Persistence).
const SWEEP_GRACE_MS = 24 * 60 * 60 * 1000;

// WHY: once per app session; a remount of the boot screen would sweep again.
let hasSwept = false;

// Removes the card and conversation files nothing uses, once the database is ready.
export function useFileSweep(isReady: boolean) {
  const { sweepAttachmentsMutation, sweepConversationAttachmentsMutation } = useMobileQueries();
  const { mutate } = useMutation({
    ...sweepAttachmentsMutation(),
    onError: (error) => console.error("Failed to sweep unused card files", error),
  });
  const { mutate: mutateConversations } = useMutation({
    ...sweepConversationAttachmentsMutation(),
    onError: (error) => console.error("Failed to sweep unused conversation files", error),
  });

  useEffect(() => {
    if (!isReady || hasSwept) return;
    hasSwept = true;
    const createdBefore = new Date(Date.now() - SWEEP_GRACE_MS);
    mutate({ createdBefore });
    mutateConversations({ createdBefore });
  }, [isReady, mutate, mutateConversations]);
}

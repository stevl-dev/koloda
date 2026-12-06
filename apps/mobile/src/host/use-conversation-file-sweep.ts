import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { useMobileQueries } from "./queries-context";

// WHY: a file attached to a conversation that is not saved yet has no use so far; the grace window keeps it until
// that conversation can be saved (ASSISTANT-CONVERSATIONS.md §What Doesn't Get Saved).
const SWEEP_GRACE_MS = 24 * 60 * 60 * 1000;

// WHY: once per app session; a remount of the boot screen would sweep again.
let hasSwept = false;

// Removes the conversation files no saved conversation uses, once the database is ready.
export function useConversationFileSweep(isReady: boolean) {
  const { sweepConversationAttachmentsMutation } = useMobileQueries();
  const { mutate } = useMutation({
    ...sweepConversationAttachmentsMutation(),
    onError: (error) => console.error("Failed to sweep unused conversation files", error),
  });

  useEffect(() => {
    if (!isReady || hasSwept) return;
    hasSwept = true;
    mutate({ createdBefore: new Date(Date.now() - SWEEP_GRACE_MS) });
  }, [isReady, mutate]);
}

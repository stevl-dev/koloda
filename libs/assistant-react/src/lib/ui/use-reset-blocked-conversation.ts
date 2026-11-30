import { queriesAtom, queryKeys } from "@koloda/core-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useAtomCallback } from "jotai/utils";
import { aiProfileStateAtom } from "../state/ai-profile-state";
import { newConversationAtom } from "../state/conversation-actions";
import {
  blockedConversationRestoreAtom,
  clearBlockedConversationRestore,
  touchConversationAtom,
} from "../state/conversation-store";

export type UseResetBlockedConversationOptions = {
  conversationId: string;
  onSuccess?: () => void;
};

export function useResetBlockedConversation({ conversationId, onSuccess }: UseResetBlockedConversationOptions) {
  const queryClient = useQueryClient();
  const { deleteConversationMutation } = useAtomValue(queriesAtom);
  const newConversation = useSetAtom(newConversationAtom);
  const touchConversation = useSetAtom(touchConversationAtom);
  const setBlockedConversationRestore = useSetAtom(blockedConversationRestoreAtom);
  const readLastUsed = useAtomCallback((get) => get(aiProfileStateAtom));

  // WHY: Reset keeps the conversation id, so it must NOT go through the
  // coordinated delete: `beginDelete`+`commit` leaves a permanent host
  // tombstone for the session — a blocked row never had a pending-save queue,
  // so the fresh same-id conversation would be unsaveable until restart. A
  // blocked row has no queued/in-flight writes (it was never inserted into the
  // store), so a plain DB delete cannot race an upsert. After the row is gone,
  // create a fresh current-version conversation under the same id and mark it
  // dirty: like any conversation with an identity, it is saved while still
  // empty, so it stays in the list.
  return useMutation({
    mutationFn: async () => {
      const { mutationFn } = deleteConversationMutation();
      if (!mutationFn) throw new Error("deleteConversationMutation is missing mutationFn");
      await mutationFn({ id: conversationId }, { client: queryClient, meta: undefined });
      queryClient.removeQueries({ queryKey: queryKeys.conversations.detail(conversationId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations.all(), exact: true });
      setBlockedConversationRestore((prev) => clearBlockedConversationRestore(prev, conversationId));
      const stored = readLastUsed();
      newConversation({ id: conversationId, ...stored });
      touchConversation(conversationId);
    },
    onSuccess,
  });
}

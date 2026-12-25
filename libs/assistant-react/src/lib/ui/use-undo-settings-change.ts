import { assertSettingsDefaultsExist, parseSettingsChanges, saveSettingsValues } from "@koloda/ai";
import { queriesAtom } from "@koloda/core-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { notifySavedSettings } from "../runs/settings-change-notification";
import { markSettingsChangeUndoneAtom } from "../state/conversation-actions";
import { currentConversationIdAtom } from "../state/conversation-store";
import type { RunToolCall } from "../state/conversation-types";

/**
 * Undo writes each changed setting's old value back.
 * A setting changed since the change is overwritten (ASSISTANT-SETTINGS-CHANGES.md §Undo).
 */
export function useUndoSettingsChange(runId: string, call: RunToolCall) {
  const conversationId = useAtomValue(currentConversationIdAtom);
  const { setSettingsValuesMutation, getAlgorithmsQuery, getTemplatesQuery } = useAtomValue(queriesAtom);
  const queryClient = useQueryClient();
  const { mutateAsync: saveValues } = useMutation(setSettingsValuesMutation());
  const markUndone = useSetAtom(markSettingsChangeUndoneAtom);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const parsed = parseSettingsChanges(call.output);
  const changes = call.status === "success" && parsed !== null && parsed.length > 0 ? parsed : null;

  const undo = async () => {
    if (changes === null) return;
    const values = changes.map(({ field, from }) => ({ field, value: from }));
    setIsPending(true);
    setError(null);
    try {
      await assertSettingsDefaultsExist(values, {
        getAlgorithms: () => queryClient.fetchQuery({ ...getAlgorithmsQuery(), staleTime: 0 }),
        getTemplates: () => queryClient.fetchQuery({ ...getTemplatesQuery(), staleTime: 0 }),
      });
      await saveSettingsValues(values, (rowValues) => saveValues({ values: rowValues }));
      notifySavedSettings(values);
      if (conversationId) markUndone({ conversationId, runId, callId: call.id });
    } catch (undoError) {
      setError(undoError);
    } finally {
      setIsPending(false);
    }
  };

  // INVARIANT: null `changes` means the row offers no Undo: the call failed, or it saved nothing.
  return { changes, isUndone: call.undone === true, isPending, error, undo };
}

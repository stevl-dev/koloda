import {
  applySettingsValues,
  assertSettingsDefaultsExist,
  parseSettingsChanges,
  saveSettingsRows,
  SETTINGS_CHANGE_ROWS,
  splitSettingsChangeField,
} from "@koloda/ai";
import type { SettingsChange, SettingsChangeRow, SettingsRowContents } from "@koloda/ai";
import { queriesAtom } from "@koloda/core-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { notifySavedSettings } from "../runs/settings-change-notification";
import { markSettingsChangeUndoneAtom } from "../state/conversation-actions";
import { currentConversationIdAtom } from "../state/conversation-store";
import type { RunToolCall } from "../state/conversation-types";

type UndoSettingsChangeOptions = {
  changes: SettingsChange[];
  readRow: (row: SettingsChangeRow) => Promise<Record<string, unknown>>;
  saveRow: (row: SettingsChangeRow, content: Record<string, unknown>) => Promise<unknown>;
  getAlgorithms: () => Promise<Array<{ id: string }>>;
  getTemplates: () => Promise<Array<{ id: string }>>;
};

/**
 * Write each changed setting's old value back, reading the rows fresh.
 * A setting changed since the change is overwritten (ASSISTANT-SETTINGS-CHANGES.md §Undo).
 */
export async function undoSettingsChange({
  changes,
  readRow,
  saveRow,
  getAlgorithms,
  getTemplates,
}: UndoSettingsChangeOptions): Promise<void> {
  const values = changes.map(({ field, from }) => ({ field, value: from }));
  await assertSettingsDefaultsExist(values, { getAlgorithms, getTemplates });
  const rows: SettingsRowContents = {};
  for (const row of SETTINGS_CHANGE_ROWS) {
    if (changes.some(({ field }) => splitSettingsChangeField(field).row === row)) rows[row] = await readRow(row);
  }
  const next = applySettingsValues(rows, values);
  await saveSettingsRows(rows, next, saveRow);
}

export function useUndoSettingsChange(runId: string, call: RunToolCall) {
  const conversationId = useAtomValue(currentConversationIdAtom);
  const { getSettingsQuery, setSettingsMutation, getAlgorithmsQuery, getTemplatesQuery } = useAtomValue(queriesAtom);
  const queryClient = useQueryClient();
  const { mutateAsync: saveSettings } = useMutation(setSettingsMutation());
  const markUndone = useSetAtom(markSettingsChangeUndoneAtom);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const parsed = parseSettingsChanges(call.output);
  const changes = call.status === "success" && parsed !== null && parsed.length > 0 ? parsed : null;

  const undo = async () => {
    if (changes === null) return;
    setIsPending(true);
    setError(null);
    try {
      await undoSettingsChange({
        changes,
        readRow: async (row) => {
          const saved = await queryClient.fetchQuery({ ...getSettingsQuery(row), staleTime: 0 });
          if (saved == null) throw new Error(`No ${row} settings are saved`);
          return saved.content as Record<string, unknown>;
        },
        getAlgorithms: () => queryClient.fetchQuery({ ...getAlgorithmsQuery(), staleTime: 0 }),
        getTemplates: () => queryClient.fetchQuery({ ...getTemplatesQuery(), staleTime: 0 }),
        // WHY: the content is a row read back with one field set per change; the save checks it whole.
        saveRow: (name, content) => saveSettings({ name, content } as Parameters<typeof saveSettings>[0]),
      });
      notifySavedSettings(changes.map(({ field, from }) => ({ field, value: from })));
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

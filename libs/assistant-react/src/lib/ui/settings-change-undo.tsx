import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { Button, ErrorMessage } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useUndoSettingsChange } from "./use-undo-settings-change";
import type { RunToolCall } from "../state/conversation-types";

export type SettingsChangeUndoProps = {
  runId: string;
  call: RunToolCall;
};

export function SettingsChangeUndo({ runId, call }: SettingsChangeUndoProps) {
  const { _ } = useLingui();
  const { changes, isUndone, isPending, error, undo } = useUndoSettingsChange(runId, call);

  if (changes === null) return null;
  if (isUndone) return <span className="px-1 text-level-4">{_(msg`ai.chat.settings-change.undone`)}</span>;

  const errorProps = error ? formatAppError(error, _, ERROR_MESSAGES["db.update"]) : null;

  return (
    <div className="flex flex-col items-start gap-1">
      <Button variants={{ style: "ghost", size: "small" }} onPress={undo} isDisabled={isPending}>
        {_(msg`ai.chat.settings-change.undo`)}
      </Button>
      {errorProps ? <ErrorMessage {...errorProps} /> : null}
    </div>
  );
}

import { DEFAULT_DAY_STARTS_AT, ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { parseDueDays, spreadDueDates } from "@koloda/srs";
import { Button, Dialog, ErrorMessage, Label, TextField } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import type { ReactNode } from "react";

type SetDueDateProps = {
  // INVARIANT: graded cards only (CARDS.md §Setting a Due Date).
  ids: Card["id"][];
  /** The button that opens the dialog. */
  trigger: ReactNode;
  message?: string;
  onSuccess?: () => void;
};

export function SetDueDate({ ids, trigger, message, onSuccess }: SetDueDateProps) {
  const { _ } = useLingui();
  const { getSettingsQuery, setCardsDueDateMutation } = useAtomValue(queriesAtom);
  const settings = useQuery(getSettingsQuery("learning"));
  const { mutate, error, isPending, reset } = useWriteMutation(setCardsDueDateMutation(), ["cards", "reviews"]);
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const days = parseDueDays(text);
  const canApply = days !== null && settings.isSuccess && !isPending;

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    setText("");
    reset();
  };

  const apply = () => {
    if (!canApply) return;
    const dayStartsAt = settings.data?.content.dayStartsAt ?? DEFAULT_DAY_STARTS_AT;
    mutate(spreadDueDates({ ids, days, dayStartsAt, now: new Date() }), {
      onSuccess: () => {
        handleOpenChange(false);
        onSuccess?.();
      },
    });
  };

  return (
    <Dialog.Root isOpen={isOpen} onOpenChange={handleOpenChange}>
      {trigger}
      <Dialog.Popover variants={{ class: "my-2" }} placement="top">
        <Dialog.Body>
          <Dialog.Content variants={{ class: "gap-2 w-80" }}>
            {message && <p>{message}</p>}
            <TextField
              value={text}
              onChange={setText}
              isInvalid={text.trim() !== "" && days === null}
              onKeyDown={(e) => {
                if (e.key === "Enter") apply();
              }}
              autoFocus
            >
              <Label>{_(msg`set-due-date.days.label`)}</Label>
              <TextField.Input placeholder="3-10" />
            </TextField>
            <p className="text-level-3">{_(msg`set-due-date.days.hint`)}</p>
            {settings.error && <ErrorMessage {...formatAppError(settings.error, _, ERROR_MESSAGES["db.get"])} />}
            {error && <ErrorMessage {...formatAppError(error, _, ERROR_MESSAGES["db.update"])} />}
            <div className="flex flex-row items-center justify-center gap-4">
              <Button
                variants={{ style: "primary", size: "small" }}
                onPress={apply}
                isPending={isPending}
                isDisabled={!canApply}
              >
                {_(msg`set-due-date.confirm`)}
              </Button>
              <Button variants={{ style: "ghost", size: "small" }} slot="close">
                {_(msg`set-due-date.cancel`)}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Body>
      </Dialog.Popover>
    </Dialog.Root>
  );
}

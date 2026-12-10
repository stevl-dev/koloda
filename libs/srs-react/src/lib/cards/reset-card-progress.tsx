import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { Button, DeleteDialog, ErrorMessage, Fade, UndoIcon } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import { AnimatePresence } from "motion/react";
import { useState } from "react";

type ResetCardProgressProps = {
  id: Card["id"];
};

export function ResetCardProgress({ id }: ResetCardProgressProps) {
  const { _ } = useLingui();
  const { resetCardProgressMutation } = useAtomValue(queriesAtom);
  const { mutate, error, reset } = useWriteMutation(resetCardProgressMutation(), ["cards", "reviews"]);
  const [isOpen, setIsOpen] = useState(false);

  const handleOpenChange = (value: boolean) => {
    setIsOpen(value);
    if (value) reset();
  };

  const handleConfirm = () => {
    mutate({ id }, { onSuccess: () => setIsOpen(false) });
  };

  return (
    <DeleteDialog isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Button variants={{ style: "primary" }}>
        <UndoIcon className="size-4 min-w-4" strokeWidth={2} aria-hidden="true" />
        {_(msg`card.action.reset-progress`)}
      </Button>
      <DeleteDialog.Frame>
        <AnimatePresence>
          {error ? (
            <Fade>
              <ErrorMessage {...formatAppError(error, _, ERROR_MESSAGES["db.update"])} />
            </Fade>
          ) : (
            <Fade>{_(msg`reset-card-progress.message`)}</Fade>
          )}
        </AnimatePresence>
        <DeleteDialog.Actions>
          <DeleteDialog.Cancel>{_(msg`reset-card-progress.cancel`)}</DeleteDialog.Cancel>
          <DeleteDialog.Confirm onClick={handleConfirm} isDisabled={!!error}>
            {_(msg`reset-card-progress.confirm`)}
          </DeleteDialog.Confirm>
        </DeleteDialog.Actions>
      </DeleteDialog.Frame>
    </DeleteDialog>
  );
}

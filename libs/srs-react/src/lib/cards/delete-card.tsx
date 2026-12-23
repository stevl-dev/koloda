import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { DeleteDialog, ErrorMessage, Fade } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import { AnimatePresence } from "motion/react";

type DeleteCardProps = {
  entryId: Card["entryId"];
};

/** Deletes the card's entry, with every card of it (ENTRIES.md §Deleting Entries). */
export function DeleteCard({ entryId }: DeleteCardProps) {
  const { _ } = useLingui();
  const { deleteEntriesMutation } = useAtomValue(queriesAtom);
  const { mutate, error, reset } = useWriteMutation(deleteEntriesMutation(), ["entries", "reviews"]);

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) reset();
  };

  const handleConfirm = () => {
    mutate({ ids: [entryId] });
  };

  return (
    <DeleteDialog onOpenChange={handleOpenChange}>
      <DeleteDialog.Trigger>{_(msg`delete-card.trigger`)}</DeleteDialog.Trigger>
      <DeleteDialog.Frame>
        <AnimatePresence>
          {error ? (
            <Fade>
              <ErrorMessage {...formatAppError(error, _, ERROR_MESSAGES["db.delete"])} />
            </Fade>
          ) : (
            <Fade>{_(msg`delete-card.message`)}</Fade>
          )}
        </AnimatePresence>
        <DeleteDialog.Actions>
          <DeleteDialog.Cancel>{_(msg`delete-card.cancel`)}</DeleteDialog.Cancel>
          <DeleteDialog.Confirm onClick={handleConfirm} isDisabled={!!error}>
            {_(msg`delete-card.confirm`)}
          </DeleteDialog.Confirm>
        </DeleteDialog.Actions>
      </DeleteDialog.Frame>
    </DeleteDialog>
  );
}

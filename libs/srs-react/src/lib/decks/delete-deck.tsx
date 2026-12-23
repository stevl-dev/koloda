import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, queryKeys, useWriteMutation } from "@koloda/core-react";
import type { Deck } from "@koloda/srs";
import { DeleteDialog, ErrorMessage, Fade } from "@koloda/ui";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { AnimatePresence } from "motion/react";

type DeleteDeckProps = { id: Deck["id"] };

export function DeleteDeck({ id }: DeleteDeckProps) {
  const queryClient = useQueryClient();
  const { _ } = useLingui();
  const navigate = useNavigate({ from: "/decks/$deckId" });
  const { deleteDeckMutation, getDeckSubtreeTotalsQuery } = useAtomValue(queriesAtom);
  // WHY: deleting the deck deletes its subdecks, their cards, and the cards' reviews.
  const { mutate, error, reset } = useWriteMutation(deleteDeckMutation(), ["decks", "entries", "reviews"]);
  const { data: totals, error: totalsError } = useQuery(getDeckSubtreeTotalsQuery(id));
  const subdeckCount = Math.max((totals?.decks ?? 0) - 1, 0);
  const cardCount = totals?.cards ?? 0;
  // INVARIANT: confirmable only once the totals say what the delete removes, so the question never understates it.
  const canConfirm = !error && totals !== undefined;

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) reset();
  };

  const handleConfirm = () => {
    mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.removeQueries({ queryKey: queryKeys.decks.detail(id) });
          navigate({ to: "/decks" });
        },
      },
    );
  };

  return (
    <DeleteDialog onOpenChange={handleOpenChange}>
      <DeleteDialog.Trigger>{_(msg`delete-deck.trigger`)}</DeleteDialog.Trigger>
      <DeleteDialog.Frame>
        <AnimatePresence>
          {error ? (
            <Fade>
              <ErrorMessage {...formatAppError(error, _, ERROR_MESSAGES["db.delete"])} />
            </Fade>
          ) : totalsError ? (
            <Fade>
              <ErrorMessage {...formatAppError(totalsError, _, ERROR_MESSAGES["db.get"])} />
            </Fade>
          ) : (
            totals && (
              <Fade>
                {subdeckCount > 0
                  ? _(msg`delete-deck.message-subtree ${subdeckCount} ${cardCount}`)
                  : _(msg`${plural(cardCount, { other: "delete-deck.message" })}`)}
              </Fade>
            )
          )}
        </AnimatePresence>
        <DeleteDialog.Actions>
          <DeleteDialog.Cancel>{_(msg`delete-deck.cancel`)}</DeleteDialog.Cancel>
          <DeleteDialog.Confirm onClick={handleConfirm} isDisabled={!canConfirm}>
            {_(msg`delete-deck.confirm`)}
          </DeleteDialog.Confirm>
        </DeleteDialog.Actions>
      </DeleteDialog.Frame>
    </DeleteDialog>
  );
}

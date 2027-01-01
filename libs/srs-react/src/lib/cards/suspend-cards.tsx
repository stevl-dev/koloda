import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { Button, ErrorMessage, PauseIcon, PlayIcon } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";

type SuspendCardsProps = {
  cards: Pick<Card, "id" | "isSuspended">[];
  style: "primary" | "ghost";
};

// WHY: the icon is as large as those of the buttons beside it: the card's details in one style, the selection bar in
// the other.
const ICON_PROPS = {
  primary: { className: "size-4 min-w-4", strokeWidth: 2 },
  ghost: { className: "size-5 min-w-5", strokeWidth: 1.75 },
};

/** One button that suspends the cards, or unsuspends them when all of them are (CARDS.md §Suspending Cards). */
export function SuspendCards({ cards, style }: SuspendCardsProps) {
  const { _ } = useLingui();
  const { setCardsSuspendedMutation } = useAtomValue(queriesAtom);
  const { mutate, error, isPending } = useWriteMutation(setCardsSuspendedMutation(), ["cards"]);
  const isSuspended = !cards.every((card) => card.isSuspended);
  const Icon = isSuspended ? PauseIcon : PlayIcon;

  // WHY: a disabled button would drop the keyboard focus during the save.
  const handleClick = () => {
    if (!isPending) mutate({ ids: cards.map((card) => card.id), isSuspended });
  };

  return (
    <>
      <Button variants={{ style }} onClick={handleClick}>
        <Icon {...ICON_PROPS[style]} aria-hidden="true" />
        <span>{isSuspended ? _(msg`suspend-cards.suspend`) : _(msg`suspend-cards.unsuspend`)}</span>
      </Button>
      {error && <ErrorMessage {...formatAppError(error, _, ERROR_MESSAGES["db.update"])} />}
    </>
  );
}

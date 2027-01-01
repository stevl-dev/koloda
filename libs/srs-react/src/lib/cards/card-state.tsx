import type { Card } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { tv } from "tailwind-variants";
import { CARD_STATES } from "./card-rules";

const cardState = tv({
  base: "inline-flex px-1 rounded-md border-2 font-bold tracking-tighter whitespace-nowrap",
  variants: {
    state: {
      untouched: "border-fg-lesson-type-blue bg-lesson-type-blue/25 text-lesson-type-blue",
      learn: "border-fg-lesson-type-red bg-lesson-type-red/10 text-lesson-type-red",
      review: "border-fg-lesson-type-green bg-lesson-type-green/10 text-lesson-type-green",
      relearn: "border-fg-lesson-type-red bg-lesson-type-red/10 text-lesson-type-red",
      suspended: "border-main text-level-3",
    },
  },
});

type CardStateProps = { card: Pick<Card, "state" | "isSuspended"> };

/** The card's state, and beside it a mark when the card is suspended. */
export function CardState({ card }: CardStateProps) {
  const { _ } = useLingui();
  const state = CARD_STATES[card.state];

  // WHY: no wrap, since a second line would make the card's table row taller than the others (CARDS-TABLE.md §Cells).
  return (
    <div className="flex flex-row gap-1">
      {state && <div className={cardState({ state: state.state })}>{_(state.t)}</div>}
      {card.isSuspended && <div className={cardState({ state: "suspended" })}>{_(msg`card.suspended`)}</div>}
    </div>
  );
}

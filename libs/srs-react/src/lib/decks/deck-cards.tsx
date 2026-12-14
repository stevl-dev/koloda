import { queriesAtom } from "@koloda/core-react";
import type { Deck } from "@koloda/srs";
import { QueryState, ToggleGroup, useIsWide } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { AddCard } from "../cards/add-card";
import { CardsStack } from "../cards/cards-stack";
import { CardsTable } from "../cards/cards-table";
import { cardsViewAtom, CardsViewToggle } from "../cards/cards-view-toggle";

type DeckCardsProps = { deckId: Deck["id"] };

type Scope = "deck" | "subtree";

export function DeckCards({ deckId }: DeckCardsProps) {
  const { _ } = useLingui();
  const isMobile = !useIsWide();
  const { getDeckQuery, getCardsQuery, getDecksQuery } = useAtomValue(queriesAtom);
  const { data } = useQuery(getDeckQuery(deckId));
  const { data: decks } = useQuery(getDecksQuery());
  const hasSubdecks = !!decks?.some((deck) => deck.parentId === deckId);
  const [scope, setScope] = useState<Scope>("deck");
  const withSubdecks = hasSubdecks && scope === "subtree";
  const query = useQuery(getCardsQuery(withSubdecks ? { deckId, withSubdecks } : { deckId }));
  const chosenView = useAtomValue(cardsViewAtom);
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null);

  // WHY: narrow screens force the stack without overwriting the chosen view, so widening restores it.
  const view = isMobile ? "stack" : chosenView;

  if (!data) return null;

  return (
    <div className="self-center flex flex-col gap-2 w-full max-w-main p-2 wd:p-4">
      <div className="flex flex-row items-center gap-4">
        <CardsViewToggle key="toggle" />
        {hasSubdecks && (
          <ToggleGroup
            aria-label={_(msg`cards.scope.label`)}
            selectedKeys={[scope]}
            disallowEmptySelection
            onSelectionChange={([key]) => {
              if (key === "deck" || key === "subtree") setScope(key);
            }}
          >
            <ToggleGroup.Item id="deck">{_(msg`cards.scope.deck`)}</ToggleGroup.Item>
            <ToggleGroup.Item id="subtree">{_(msg`cards.scope.subtree`)}</ToggleGroup.Item>
          </ToggleGroup>
        )}
        <div className="grow flex flex-row" id="deck-cards-controls" ref={setPortalContainer} />
        <AddCard deckId={deckId} templateId={data.templateId} key="add" />
      </div>
      <QueryState query={query}>
        {() => (
          <AnimatePresence mode="popLayout">
            {view === "stack" && (
              <CardsStack
                deckId={deckId}
                withSubdecks={withSubdecks}
                controlsNode={portalContainer}
                key={`stack-${withSubdecks}`}
              />
            )}
            {view === "table" && (
              <CardsTable
                deckId={deckId}
                withSubdecks={withSubdecks}
                controlsNode={portalContainer}
                key={`table-${withSubdecks}`}
              />
            )}
          </AnimatePresence>
        )}
      </QueryState>
    </div>
  );
}

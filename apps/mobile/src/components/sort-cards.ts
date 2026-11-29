import type { Card, Template } from "@koloda/srs";
import { cardFieldText } from "@koloda/srs-react/cards";

export type CardSortKey =
  | { by: "field"; index: number }
  | { by: "state" }
  | { by: "dueAt" }
  | { by: "createdAt" }
  | { by: "updatedAt" };

export type CardSort = CardSortKey & { isDescending: boolean };

// INVARIANT: orders cards as desktop's table does with TanStack Table 9.0.0's sort functions: a field by its shown
// text, lowercased, compared by code unit (`sortFn_text`); a time by its instant, a missing one counting as the
// earliest (`sortFn_datetime` compares null as 0); the state by its number. Ties keep the cards' given order in
// both directions, as the table's sorted row model does.
export function sortCards(cards: Card[], sort: CardSort | null, templateMap: Map<Template["id"], Template>): Card[] {
  if (!sort) return cards;
  const value = (card: Card): string | number => {
    switch (sort.by) {
      case "field":
        return cardFieldText(card, templateMap.get(card.templateId), sort.index).toLowerCase();
      case "state":
        return card.state;
      default:
        return card[sort.by]?.getTime() ?? 0;
    }
  };
  const direction = sort.isDescending ? -1 : 1;
  return cards
    .map((card, index) => ({ card, index, value: value(card) }))
    .sort((a, b) => (a.value === b.value ? a.index - b.index : (a.value > b.value ? 1 : -1) * direction))
    .map(({ card }) => card);
}

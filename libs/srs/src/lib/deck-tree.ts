import type { Deck } from "./decks";

/** The fields the tree reads from a deck. */
type TreeDeck = Pick<Deck, "id" | "parentId">;

export type DeckTreeNode<T extends TreeDeck> = {
  deck: T;
  depth: number;
  children: DeckTreeNode<T>[];
};

/**
 * Builds the deck tree from resolved parents (`Deck.parentId`), keeping the input order among siblings: the repos
 * list decks by title, so siblings come out by title. A deck whose parent is not in `decks` is a root.
 */
// INVARIANT: resolved parents never form a cycle, so every deck is reached once from a root.
export function buildDeckTree<T extends TreeDeck>(decks: readonly T[]): DeckTreeNode<T>[] {
  const nodes = new Map<string, DeckTreeNode<T>>(decks.map((deck) => [deck.id, { deck, depth: 0, children: [] }]));
  const roots: DeckTreeNode<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.deck.parentId ? nodes.get(node.deck.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const setDepth = (node: DeckTreeNode<T>, depth: number) => {
    node.depth = depth;
    for (const child of node.children) setDepth(child, depth + 1);
  };
  for (const root of roots) setDepth(root, 0);
  return roots;
}

export type DeckTreeRow<T extends TreeDeck> = {
  deck: T;
  depth: number;
  hasChildren: boolean;
  isCollapsed: boolean;
};

/** The rows a list shows, depth first: the decks under a collapsed deck are left out. */
export function deckTreeRows<T extends TreeDeck>(
  roots: readonly DeckTreeNode<T>[],
  collapsedIds: ReadonlySet<string>,
): DeckTreeRow<T>[] {
  const rows: DeckTreeRow<T>[] = [];
  const visit = (node: DeckTreeNode<T>) => {
    const isCollapsed = node.children.length > 0 && collapsedIds.has(node.deck.id);
    rows.push({ deck: node.deck, depth: node.depth, hasChildren: node.children.length > 0, isCollapsed });
    if (!isCollapsed) node.children.forEach(visit);
  };
  roots.forEach(visit);
  return rows;
}

/** Deck `id` and every deck below it, by the resolved parents. */
export function deckSubtreeIds(decks: readonly TreeDeck[], id: string): Set<string> {
  const ids = new Set([id]);
  let isGrowing = true;
  while (isGrowing) {
    isGrowing = false;
    for (const deck of decks) {
      if (deck.parentId && ids.has(deck.parentId) && !ids.has(deck.id)) {
        ids.add(deck.id);
        isGrowing = true;
      }
    }
  }
  return ids;
}

/** A deck's path from its root, titles joined by " › " as the assistant joins them. */
export function deckPath(decks: readonly (TreeDeck & Pick<Deck, "title">)[], id: string): string {
  const byId = new Map(decks.map((deck) => [deck.id, deck]));
  const titles: string[] = [];
  const seen = new Set<string>();
  let deck = byId.get(id);
  while (deck && !seen.has(deck.id)) {
    seen.add(deck.id);
    titles.unshift(deck.title);
    deck = deck.parentId ? byId.get(deck.parentId) : undefined;
  }
  return titles.join(" › ");
}

/**
 * The parent a drop gives the dragged deck: the deck it was dropped on, or null for the top level. Undefined when the
 * drop is refused, because the target is the deck itself or below it, or changes nothing.
 */
export function deckDropParent(
  decks: readonly TreeDeck[],
  deckId: string,
  targetId: string | null,
): string | null | undefined {
  const deck = decks.find((candidate) => candidate.id === deckId);
  if (!deck) return undefined;
  if (targetId !== null) {
    if (!decks.some((candidate) => candidate.id === targetId)) return undefined;
    if (deckSubtreeIds(decks, deckId).has(targetId)) return undefined;
  }
  if ((deck.parentId ?? null) === targetId) return undefined;
  return targetId;
}

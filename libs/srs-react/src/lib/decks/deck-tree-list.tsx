import { buildDeckTree, deckTreeRows } from "@koloda/srs";
import type { Deck } from "@koloda/srs";
import { Button, ChevronRightIcon, Layout } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { tv } from "tailwind-variants";

// WHY: which decks are collapsed is per device (docs/decisions/STORAGE-BUCKETS.md), so it lives in `localStorage`,
// not in a synced setting.
export const collapsedDecksAtom = atomWithStorage<string[]>("decks-collapsed", []);

const toggleIcon = tv({
  base: "motion:transition-transform",
  variants: { isExpanded: { true: "rotate-90" } },
});

// WHY: rem per level; depth is unbounded, so it cannot be a recipe variant.
const INDENT_REM = 1;

type DeckTreeListProps = {
  decks: Deck[];
  renderLink: (deck: Deck) => ReactNode;
};

/** The decks as a tree, siblings in list order; a deck with subdecks has a toggle that collapses them. */
export function DeckTreeList({ decks, renderLink }: DeckTreeListProps) {
  const { _ } = useLingui();
  const [collapsedIds, setCollapsedIds] = useAtom(collapsedDecksAtom);
  const rows = useMemo(() => deckTreeRows(buildDeckTree(decks), new Set(collapsedIds)), [decks, collapsedIds]);
  // WHY: a flat library keeps its rows flush; the toggle column appears with the first subdeck.
  const hasToggles = rows.some((row) => row.hasChildren);

  const toggle = (id: Deck["id"]) =>
    setCollapsedIds((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  return (
    <div className="flex flex-col">
      {rows.map(({ deck, depth, hasChildren, isCollapsed }) => {
        const title = deck.title;
        return (
          <Layout.SidebarItem key={deck.id}>
            <div
              className="flex flex-row items-center gap-1"
              style={{ paddingInlineStart: `${depth * INDENT_REM}rem` }}
            >
              {hasChildren && (
                <Button
                  variants={{ style: "ghost", size: "smallIcon" }}
                  className="ms-1"
                  aria-expanded={!isCollapsed}
                  aria-label={isCollapsed ? _(msg`deck-tree.expand ${title}`) : _(msg`deck-tree.collapse ${title}`)}
                  onPress={() => toggle(deck.id)}
                >
                  <ChevronRightIcon className={toggleIcon({ isExpanded: !isCollapsed })} />
                </Button>
              )}
              {hasToggles && !hasChildren && <div className="ms-1 w-8 shrink-0" />}
              <div className="relative flex flex-col flex-1 min-w-0">{renderLink(deck)}</div>
            </div>
          </Layout.SidebarItem>
        );
      })}
    </div>
  );
}

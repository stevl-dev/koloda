import { buildDeckTree, deckDropParent, deckTreeRows } from "@koloda/srs";
import type { Deck, DeckTreeRow } from "@koloda/srs";
import { Button, ChevronRightIcon, Layout } from "@koloda/ui";
import { DragDropProvider, PointerSensor, useDraggable, useDragOperation, useDroppable } from "@dnd-kit/react";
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

// WHY: a droppable id of its own; deck ids are UUIDs, so it cannot name a deck.
export const TOP_LEVEL_DROP = "top-level";

const toggleIcon = tv({
  base: "motion:transition-transform",
  variants: { isExpanded: { true: "rotate-90" } },
});

const deckRow = tv({
  base: "flex flex-row items-center gap-1 animate-colors",
  variants: {
    isDragging: { true: "opacity-50" },
    isDropTarget: { true: "bg-button-hover" },
  },
});

const topLevelDrop = tv({
  base: "m-2 p-3 rounded-lg border-2 border-dashed border-button-bordered fg-level-3 text-center animate-colors",
  variants: { isDropTarget: { true: "bg-button-hover fg-level-1" } },
});

// WHY: rem per level; depth is unbounded, so it cannot be a recipe variant.
const INDENT_REM = 1;

type DeckTreeListProps = {
  decks: Deck[];
  renderLink: (deck: Deck) => ReactNode;
  /** Moves a dragged deck under another deck, or to the top level with null. Without it, nothing drags. */
  onMove?: (deck: Deck, parentId: Deck["id"] | null) => void;
};

/**
 * The decks as a tree, siblings in list order; a deck with subdecks has a toggle that collapses them. With `onMove`,
 * a deck dragged onto another moves under it, and one dragged onto the top-level area moves to the top level.
 */
// WHY: pointer only; the parent picker on Details is the keyboard way to move a deck (docs/specs/DECKS.md).
export function DeckTreeList({ decks, renderLink, onMove }: DeckTreeListProps) {
  const [collapsedIds, setCollapsedIds] = useAtom(collapsedDecksAtom);
  const rows = useMemo(() => deckTreeRows(buildDeckTree(decks), new Set(collapsedIds)), [decks, collapsedIds]);
  // WHY: a flat library keeps its rows flush; the toggle column appears with the first subdeck.
  const hasToggles = rows.some((row) => row.hasChildren);

  const toggle = (id: Deck["id"]) =>
    setCollapsedIds((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  // WHY: the provider wraps the list even without `onMove`, since every row's drag hooks need its manager.
  return (
    <DragDropProvider
      sensors={[PointerSensor]}
      onDragEnd={({ operation, canceled }) => {
        if (!onMove || canceled || !operation.source || !operation.target) return;
        const move = dropMove(decks, operation.source.id, operation.target.id);
        if (move) onMove(move.deck, move.parentId);
      }}
    >
      <div className="flex flex-col">
        {onMove && <TopLevelDrop decks={decks} />}
        {rows.map((row) => (
          <DeckTreeItem
            key={row.deck.id}
            row={row}
            decks={decks}
            isDraggable={!!onMove}
            hasToggles={hasToggles}
            onToggle={toggle}
            renderLink={renderLink}
          />
        ))}
      </div>
    </DragDropProvider>
  );
}

/** The move a drop of deck `sourceId` on droppable `targetId` makes, or undefined for a refused or idle drop. */
export function dropMove(decks: Deck[], sourceId: string | number, targetId: string | number) {
  const deck = decks.find((candidate) => candidate.id === sourceId);
  if (!deck) return undefined;
  const parentId = deckDropParent(decks, deck.id, targetId === TOP_LEVEL_DROP ? null : String(targetId));
  return parentId === undefined ? undefined : { deck, parentId };
}

/** Whether dropping the dragged deck on `targetId` would move it; false while nothing drags. */
function useIsDropAllowed(decks: Deck[], targetId: Deck["id"] | null, isDraggable: boolean) {
  const { source } = useDragOperation();
  if (!isDraggable || !source) return false;
  return deckDropParent(decks, String(source.id), targetId) !== undefined;
}

type DeckTreeItemProps = {
  row: DeckTreeRow<Deck>;
  decks: Deck[];
  isDraggable: boolean;
  hasToggles: boolean;
  onToggle: (id: Deck["id"]) => void;
  renderLink: (deck: Deck) => ReactNode;
};

function DeckTreeItem({ row, decks, isDraggable, hasToggles, onToggle, renderLink }: DeckTreeItemProps) {
  const { _ } = useLingui();
  const { deck, depth, hasChildren, isCollapsed } = row;
  const title = deck.title;
  const { ref: dragRef, isDragging } = useDraggable({ id: deck.id, disabled: !isDraggable });
  // WHY: a refused target takes no drop, so it never lights up and its drop ends with no target.
  const isDropAllowed = useIsDropAllowed(decks, deck.id, isDraggable);
  const { ref: dropRef, isDropTarget } = useDroppable({ id: deck.id, disabled: !isDropAllowed });

  return (
    <Layout.SidebarItem>
      <div
        ref={(element) => {
          dragRef(element);
          dropRef(element);
        }}
        className={deckRow({ isDragging, isDropTarget })}
        style={{ paddingInlineStart: `${depth * INDENT_REM}rem` }}
      >
        {hasChildren && (
          <Button
            variants={{ style: "ghost", size: "smallIcon" }}
            className="ms-1"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? _(msg`deck-tree.expand ${title}`) : _(msg`deck-tree.collapse ${title}`)}
            onPress={() => onToggle(deck.id)}
          >
            <ChevronRightIcon className={toggleIcon({ isExpanded: !isCollapsed })} />
          </Button>
        )}
        {hasToggles && !hasChildren && <div className="ms-1 w-8 shrink-0" />}
        <div className="relative flex flex-col flex-1 min-w-0">{renderLink(deck)}</div>
      </div>
    </Layout.SidebarItem>
  );
}

/** Where a dragged deck drops to move to the top level; shown only while a deck that can move there drags. */
function TopLevelDrop({ decks }: { decks: Deck[] }) {
  const { _ } = useLingui();
  const isDropAllowed = useIsDropAllowed(decks, null, true);
  const { ref, isDropTarget } = useDroppable({ id: TOP_LEVEL_DROP, disabled: !isDropAllowed });

  if (!isDropAllowed) return null;
  return (
    <div ref={ref} className={topLevelDrop({ isDropTarget })}>
      {_(msg`deck-tree.drop-top-level`)}
    </div>
  );
}

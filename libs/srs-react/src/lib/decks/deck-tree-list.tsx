import { buildDeckTree, deckDropParent, deckTreeRows } from "@koloda/srs";
import type { Deck, DeckTreeRow } from "@koloda/srs";
import { Layout } from "@koloda/ui";
import { AutoScroller, Cursor, Feedback, PreventSelection } from "@dnd-kit/dom";
import { DragDropProvider, PointerSensor, useDraggable, useDragOperation, useDroppable } from "@dnd-kit/react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { tv } from "tailwind-variants";
import { DeckTreeToggle } from "./deck-tree-toggle";

// WHY: which decks are collapsed is per device (docs/decisions/STORAGE-BUCKETS.md), so it lives in `localStorage`,
// not in a synced setting.
export const collapsedDecksAtom = atomWithStorage<string[]>("decks-collapsed", []);

// WHY: a droppable id of its own; deck ids are UUIDs, so it cannot name a deck.
export const TOP_LEVEL_DROP = "top-level";

// WHY: no gap; the link's own padding spaces the title from the indent and the toggle. The open deck's link marks
// itself `data-current`, and its row takes the same background, so the indent and the toggle are part of it.
const deckRow = tv({
  base: "flex flex-row items-center has-data-current:bg-main-sidebar-link-active animate-colors",
  variants: {
    isDragging: { true: "opacity-50" },
    isDropTarget: { true: "bg-button-hover" },
  },
});

const topLevelDrop = tv({
  base: "m-2 p-3 rounded-lg border-2 border-dashed border-button-bordered fg-level-3 text-center animate-colors",
  variants: { isDropTarget: { true: "bg-button-hover fg-level-1" } },
});

// WHY: dragging is pointer only, so the defaults minus Accessibility, which would make each row a tab stop and tell
// screen readers it picks up with Space or Enter. Module constants, since the provider reapplies a changed array
// and would drop the scroll plugins the manager adds at creation.
const DRAG_SENSORS = [PointerSensor];
const DRAG_PLUGINS = [AutoScroller, Cursor, Feedback, PreventSelection];

// WHY: rem per level; depth is unbounded, so it cannot be a recipe variant.
export const DECK_INDENT_REM = 1;

// WHY: half the usual step; the dots show the depth, so the list spends less of its width on indent.
const DECK_LIST_INDENT_REM = 0.5;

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

  const toggle = (id: Deck["id"]) =>
    setCollapsedIds((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  // WHY: the provider wraps the list even without `onMove`, since every row's drag hooks need its manager.
  return (
    <DragDropProvider
      sensors={DRAG_SENSORS}
      plugins={DRAG_PLUGINS}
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
  onToggle: (id: Deck["id"]) => void;
  renderLink: (deck: Deck) => ReactNode;
};

function DeckTreeItem({ row, decks, isDraggable, onToggle, renderLink }: DeckTreeItemProps) {
  const { deck, depth, hasChildren, isCollapsed } = row;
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
      >
        {depth > 0 && <DeckDepthDots depth={depth} />}
        <div className="relative flex flex-col flex-1 min-w-0">{renderLink(deck)}</div>
        {hasChildren && (
          <DeckTreeToggle
            title={deck.title}
            isCollapsed={isCollapsed}
            placement="end"
            onToggle={() => onToggle(deck.id)}
          />
        )}
      </div>
    </Layout.SidebarItem>
  );
}

// WHY: the dots fill the indent where it shows, between the link's 1rem padding and the title, so the strip starts
// a quarter rem short of that padding; each dot then lines up with an ancestor's title, and the last one is a step
// before the title. `z-1` keeps them over the current link's background.
const depthDots = "absolute inset-y-0 start-3 z-1 flex flex-row w-full pointer-events-none";

/** A subdeck's indent, with one dot per level below the top in front of the title. */
function DeckDepthDots({ depth }: { depth: number }) {
  return (
    <div aria-hidden="true" className="relative shrink-0" style={{ width: `${depth * DECK_LIST_INDENT_REM}rem` }}>
      <div className={depthDots}>
        {Array.from({ length: depth }, (_, level) => (
          <div key={level} className="flex flex-row flex-1 items-center justify-center">
            <div className="size-1 rounded-full bg-fg-level-4" />
          </div>
        ))}
      </div>
    </div>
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

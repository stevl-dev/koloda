import { queriesAtom } from "@koloda/core-react";
import { buildDeckTree, deckPath, deckSubtreeIds, deckTreeRows } from "@koloda/srs";
import type { Deck } from "@koloda/srs";
import { Select } from "@koloda/ui";
import type { SelectProps } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { DeckDepthDots } from "./deck-depth-dots";

// WHY: a select key is a string, so the top level, which stores null, needs a key of its own.
const TOP_LEVEL_KEY = "top-level";

// WHY: faded, not disabled, so the choice of no parent stands apart from the decks.
const topLevelLabel = "block truncate text-level-3";

type ParentOption = { id: string; title: string; depth: number; path: string };

type DeckParentPickerProps = Omit<SelectProps<ParentOption>, "value" | "onChange" | "items" | "children"> & {
  value: Deck["id"] | null | undefined;
  onChange: (parentId: Deck["id"] | null) => void;
  /** The deck being edited: it and every deck below it cannot be its parent. */
  deckId?: Deck["id"];
};

/** Picks a deck's parent from the decks as an indented tree, or none for the top level. */
export function DeckParentPicker({ value, onChange, deckId, ...props }: DeckParentPickerProps) {
  const { _ } = useLingui();
  const { getDecksQuery } = useAtomValue(queriesAtom);
  const { data } = useQuery(getDecksQuery());
  const topLevel = _(msg`deck-parent-picker.top-level`);

  const options = useMemo(() => {
    if (!data) return [];
    const excludedIds = deckId ? deckSubtreeIds(data, deckId) : new Set<string>();
    const rows = deckTreeRows(buildDeckTree(data.filter((deck) => !excludedIds.has(deck.id))), new Set());
    return [
      { id: TOP_LEVEL_KEY, title: topLevel, depth: 0, path: topLevel },
      ...rows.map(({ deck, depth }) => ({ id: deck.id, title: deck.title, depth, path: deckPath(data, deck.id) })),
    ];
  }, [data, deckId, topLevel]);

  if (!data) return null;

  return (
    <Select
      label={_(msg`deck-parent-picker.label`)}
      items={options}
      value={value ?? TOP_LEVEL_KEY}
      onChange={(key) => {
        if (typeof key === "string") onChange(key === TOP_LEVEL_KEY ? null : key);
      }}
      {...props}
    >
      {({ id, title, depth, path }) => (
        // WHY: named by its path, since titles may repeat and the dots are hidden from assistive technology; typing
        // still finds a deck by its title.
        <Select.ListBoxItem textValue={title} aria-label={path} key={id}>
          {id === TOP_LEVEL_KEY ? (
            <span className={topLevelLabel}>{title}</span>
          ) : (
            <DeckOptionLabel title={title} depth={depth} />
          )}
        </Select.ListBoxItem>
      )}
    </Select>
  );
}

type DeckOptionLabelProps = { title: string; depth: number };

/** A deck in a select's list, after one dot per level below the top. */
export function DeckOptionLabel({ title, depth }: DeckOptionLabelProps) {
  return (
    <span className="flex flex-row min-w-0">
      {/* WHY: the dots mark the list only; the chosen deck shows flush in the select's button. */}
      <span className="contents [button_&]:hidden">
        <DeckDepthDots depth={depth} />
      </span>
      <span className="truncate">{title}</span>
    </span>
  );
}

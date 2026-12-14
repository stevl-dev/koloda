import { Button, ChevronRightIcon } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { tv } from "tailwind-variants";

// WHY: `Button` replaces its recipe with a `className` prop, so the margin goes in through `variants.class`.
// `end` insets the icon by 1rem, the same as a sidebar link's padding. It is positioned so it paints over the link
// before it, which is too, and its focus ring is not hidden under the open deck's link background.
const toggleButton = {
  start: { style: "ghost", size: "smallIcon", class: "ms-1" },
  end: { style: "ghost", size: "miniIcon", class: "relative shrink-0 me-3" },
} as const;

const toggleIcon = tv({
  base: "motion:transition-transform",
  variants: {
    isExpanded: { true: "rotate-90" },
    placement: { start: "", end: "size-4" },
  },
  defaultVariants: { placement: "start" },
});

// WHY: the smaller `end` icon thins its stroke with it, so it takes a heavier one to read at the same weight.
const toggleIconStroke = { start: 1.5, end: 2 } as const;

type DeckTreeToggleProps = {
  title: string;
  isCollapsed: boolean;
  onToggle: () => void;
  /** `start` sits before the title; `end` is the smaller toggle after it, at the end of a deck list row. */
  placement?: "start" | "end";
};

/** Collapses or expands the subdecks under a deck row. */
export function DeckTreeToggle({ title, isCollapsed, onToggle, placement = "start" }: DeckTreeToggleProps) {
  const { _ } = useLingui();

  return (
    <Button
      variants={toggleButton[placement]}
      aria-expanded={!isCollapsed}
      aria-label={isCollapsed ? _(msg`deck-tree.expand ${title}`) : _(msg`deck-tree.collapse ${title}`)}
      onPress={onToggle}
    >
      <ChevronRightIcon
        className={toggleIcon({ isExpanded: !isCollapsed, placement })}
        strokeWidth={toggleIconStroke[placement]}
      />
    </Button>
  );
}

/** Holds the toggle column's place on a row without subdecks, so titles line up. */
export function DeckTreeToggleSpacer() {
  return <div className="ms-1 w-8 shrink-0" />;
}

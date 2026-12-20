import { Button, ChevronRightIcon } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { tv } from "tailwind-variants";

const toggleIcon = tv({
  base: "size-4 motion:transition-transform",
  variants: { isExpanded: { true: "rotate-90" } },
});

type DeckTreeToggleProps = {
  title: string;
  isCollapsed: boolean;
  onToggle: () => void;
  /** Classes that place the toggle in its row, such as a margin. */
  className?: string;
};

/** Collapses or expands the subdecks under a deck row; it sits after the deck's title. */
export function DeckTreeToggle({ title, isCollapsed, onToggle, className }: DeckTreeToggleProps) {
  const { _ } = useLingui();

  // WHY: `Button` replaces its recipe with a `className` prop, so classes go in through `variants.class`. It is
  // positioned so it paints over a positioned title before it, and its focus ring is not hidden under that title's
  // background.
  return (
    <Button
      variants={{ style: "ghost", size: "miniIcon", class: ["relative shrink-0", className] }}
      aria-expanded={!isCollapsed}
      aria-label={isCollapsed ? _(msg`deck-tree.expand ${title}`) : _(msg`deck-tree.collapse ${title}`)}
      onPress={onToggle}
    >
      <DeckTreeChevron isExpanded={!isCollapsed} />
    </Button>
  );
}

type DeckTreeChevronProps = { isExpanded: boolean };

/** The toggle's chevron, pointing down while the subdecks show; for a control that is wider than the toggle. */
export function DeckTreeChevron({ isExpanded }: DeckTreeChevronProps) {
  // WHY: at 16px, the icons' usual 1.5 stroke reads too thin.
  return <ChevronRightIcon aria-hidden="true" className={toggleIcon({ isExpanded })} strokeWidth={2} />;
}

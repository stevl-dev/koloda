import { Button, ChevronRightIcon } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { tv } from "tailwind-variants";

const toggleIcon = tv({
  base: "motion:transition-transform",
  variants: { isExpanded: { true: "rotate-90" } },
});

type DeckTreeToggleProps = {
  title: string;
  isCollapsed: boolean;
  onToggle: () => void;
};

/** Collapses or expands the subdecks under a deck row. */
export function DeckTreeToggle({ title, isCollapsed, onToggle }: DeckTreeToggleProps) {
  const { _ } = useLingui();

  return (
    <Button
      variants={{ style: "ghost", size: "smallIcon" }}
      className="ms-1"
      aria-expanded={!isCollapsed}
      aria-label={isCollapsed ? _(msg`deck-tree.expand ${title}`) : _(msg`deck-tree.collapse ${title}`)}
      onPress={onToggle}
    >
      <ChevronRightIcon className={toggleIcon({ isExpanded: !isCollapsed })} />
    </Button>
  );
}

/** Holds the toggle column's place on a row without subdecks, so titles line up. */
export function DeckTreeToggleSpacer() {
  return <div className="ms-1 w-8 shrink-0" />;
}

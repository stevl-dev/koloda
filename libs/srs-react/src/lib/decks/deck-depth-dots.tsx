import type { TWVProps } from "@koloda/ui";
import { tv } from "tailwind-variants";

// WHY: rem per level; half a full step, since the dots show the depth and the title keeps more width.
const DEPTH_DOTS_STEP_REM = 0.5;

// WHY: the strip starts half a step before a top-level title, so each dot is centred under an ancestor's title and
// the last one is a step before this title. `link` is for a title inside a sidebar link, past its 1rem padding;
// `z-1` keeps the dots over the open deck's link background.
const depthDots = tv({
  base: "absolute inset-y-0 z-1 flex flex-row w-full pointer-events-none",
  variants: {
    titleInset: { none: "-start-1", link: "start-3" },
  },
  defaultVariants: { titleInset: "none" },
});

type DeckDepthDotsProps = { depth: number } & TWVProps<typeof depthDots>;

/** A subdeck's indent, with one dot per level below the top in front of the title. Renders nothing at the top. */
export function DeckDepthDots({ depth, variants }: DeckDepthDotsProps) {
  if (depth === 0) return null;
  // WHY: spans, so the dots can sit in phrasing content such as a select option's label.
  return (
    <span aria-hidden="true" className="relative shrink-0" style={{ width: `${depth * DEPTH_DOTS_STEP_REM}rem` }}>
      <span className={depthDots(variants)}>
        {Array.from({ length: depth }, (_, level) => (
          <span key={level} className="flex flex-row flex-1 items-center justify-center">
            <span className="size-1 rounded-full bg-fg-level-4" />
          </span>
        ))}
      </span>
    </span>
  );
}

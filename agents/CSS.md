# CSS Styling

## Color and design tokens

Color with semantic tokens (`bg-button-primary`, `text-level-1`, `border-input`), not Tailwind's palette,
and without `dark:` variants for token-driven differences.
Borders, shadows, focus rings, fonts, transitions, and container sizes are tokens too;
the list is `@theme` in `libs/ui/src/lib/styles/global.css`.
Do not declare a one-off CSS variable inside a component.
`/50` opacity works on color tokens, not on `bg-overlay`, which is a background image.

### Adding a new token

If no existing token fits, add one end-to-end. All three layers are required, or the class won't exist:

1. **Both scheme files** — `libs/ui/src/lib/styles/scheme-light.css` and `scheme-dark.css`,
   under the component's section, derived from lower-level tokens with `color-mix(in oklab, …)`.
2. **The `@theme` bridge** in `global.css`. This is what turns the variable into a usable class:
   ```css
   --background-color-widget: var(--bg-widget);
   ```
3. Use it: `bg-widget`.

The bridge name picks the utility.
These are Tailwind's own per-utility namespaces, which it reads before `--color-*`:

| Scheme variable | Bridge | Class |
| --- | --- | --- |
| `--bg-widget` | `--background-color-widget` | `bg-widget` |
| `--bg-widget`, a gradient | `--background-image-widget` | `bg-widget` |
| `--fg-widget` | `--text-color-widget` | `text-widget` |
| `--border-widget` | `--border-color-widget` | `border-widget` |
| `--outline-widget` | `--outline-color-widget` | `outline-widget` |
| `--shadow-widget` | `--shadow-widget` | `shadow-widget` |

- A token that is a gradient in one scheme must be a gradient in both.
  Write the plain color as a one-color gradient, as `--bg-overlay` does in `scheme-dark.css`.
- A class that paints one role with another role's token needs its own bridge.
  For example, `fill-bg-body` reads `--fill-bg-body`.
  These bridges are grouped under "borrowed roles" in `global.css`.

Never declare a one-off CSS variable inside a component. Token classes are the only sanctioned way to color things.

### Behavioral utilities

Prefer these over hand-rolled equivalents. Defined in `libs/ui/src/lib/styles/utilities.css`:

- `focus-ring` — the only sanctioned focus ring.
  Composes `data-focus-visible` so it only shows on keyboard nav.
  Variants: `group-focus-ring` (ring on the group's focused child),
  `drag-focus-ring` (ring while dragging), `error-ring` (error-colored ring), `no-focus-ring` (suppress).
- `animate-colors` — the shared color transition (`transition-colors duration-250 ease-in-out`).
  Put it in a recipe's `base` so hover/press shifts stay consistent; don't write ad-hoc transitions.
- `animate-shimmer` — no-repeat mask sweep. It slides off the content it covers for most of each cycle,
  so do not put it on a row, an icon, or a label's ancestor.
  Use `animate-shimmer-text--level-4/level-1` on a running label (pending labels, and the name of a running row).
  Use `animate-shimmer-icon` on a second copy of an icon stacked on a solid base for a running icon.
  The shimmers run only under `motion`; elsewhere gate movement and loops with the `motion:` variant
  (`motion:transition-transform`, `motion:animate-spin`), as INTERFACE-SETTINGS.md (§Motion) requires.
- `numbers-text` — shared "large number" label style.

## Conditional styling with `tailwind-variants`

A className that changes with props or state is a `tv()` recipe at module scope, never a ternary or a join.
A long static className is a module-level constant, an array of logical groups.

- Specialize a recipe with `extend` instead of duplicating its `base` and `variants`.
- Pass one-off classes through the recipe's `class` option: `label({ class: "group-disabled:text-disabled" })`.
- Give every variant with a non-empty default its `defaultVariants`.
- Type variant props with `TWVProps<typeof recipe>` from `@koloda/ui`.
- Boolean variants are verb-prefixed (`isSortable`), as `agents/CODE-STYLE.md` says.

# Adding a Color Theme

Ask for the palette source if none was given. Themes usually come as a light and dark pair, each with its own id.

Copy the closest file in `libs/ui/src/lib/styles/themes/` and import it in `global.css`.
Add the id to `LIGHT_THEMES` or `DARK_THEMES` in `libs/app/src/lib/settings-interface.ts`, then run the tests of
`libs/app`, `libs/ai`, and `apps/mobile`.
They name each other place that needs it: Rust, the `theme-boot.js` `SURFACE` map, the assistant's lists,
the phone's palette, and the syntax colors.
(`check:changed` alone skips a package you haven't touched yet.)

## What no test catches

- The theme's name in `docs/specs/INTERFACE-SETTINGS.md` (§Light Themes, §Dark Themes); then run `bun run gen:help`.
- The `@import` in `global.css`. Without it the theme falls back to the default.
- Selected switches, checkboxes, and lesson-type fills: set them in the theme with `oklch(from …)`.
  Light themes usually lighten the accent, dark themes darken it.

## Traps

- Shared borders, inputs, and hovers belong in `scheme-*.css`, not in a theme.
- Only the default themes also match without an id, through `:where(:root)` and `:where(:root.dark)`;
  `:where` keeps them weaker than the scheme files. A new theme uses only its `data-*-theme` selector.
- Titlebar colors must be hex, because Electron cannot read `oklch` or `color-mix`.
  The symbol color is `--color-mono-1`.
- The phone's `background`, `codeBackground`, and `border` are mixed by hand, as the scheme file mixes them.
- Theme labels are plain strings, not Lingui messages.

Add app checks for Settings, a lesson, and a code block on desktop and the phone, and the desktop titlebar.

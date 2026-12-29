# Adding a New Hotkey

Ask for the category, action id, label and translations, default binding or none, what it does,
and whether it fires while a text field is focused.

Add the id and label in `libs/app/src/lib/settings-hotkeys.ts` and the id to the category's `*_KEYS` in
`crates/koloda/src/domain/settings_hotkeys.rs`, then run the tests of `libs/app`; they name what disagrees.
The settings screen needs no change.

## What no test catches

- The row in `docs/specs/HOTKEYS.md` (§Catalog); then run `bun run gen:help`.
- The default in `DEFAULT_HOTKEYS_SETTINGS`.
- The handler: `useAppHotkey` with the category's scope, mounted only where the action applies.
  `ui` and `ai` pass `""` (always on), so mounting and `enabled` are their only gates.
- A new category also needs, in Rust, a field on `HotkeysSettings` and its place in `validate()`
  (the per-category loop and the `ui` conflict chain) and `fill_defaults()`;
  in TS, a `RuntimeScope` and `useHotkeyScope` where the feature mounts, when it is gated;
  and in the spec, §Categories, §Runtime Scopes, and §Scope Activation.

## Traps

- A hotkey fires in a text field only with `ignoreInputs: false`, and then only through a chord.
- Every enabled registration on a key fires, whatever `conflictBehavior` says; `"allow"` only silences the warning.

Add app checks: the row in Settings, the binding where it applies, and nothing where it must not fire.

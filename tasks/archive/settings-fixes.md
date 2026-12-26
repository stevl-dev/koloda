# Learning and interface settings fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/INTERFACE-SETTINGS.md, docs/specs/LEARNING-SETTINGS.md, agents/ADD-COLOR-THEME.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, crates/koloda/src/repo/sync/README.md, agents/RUST.md, agents/I18N.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about learning and interface settings from the audit round of 15-21 Dec 2026.

- ISET-1 to ISET-8 and LSET-4 to LSET-9 come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 9.
  They were audited at `5137e7bb`.
- Triage read the cited code again at `e7a5a5ed`, where this task branches; all fourteen still hold.
  The report's fix for ISET-4 would make the phone worse; see questions 1 and 2.
- No app ran. What the phone's picker shows in ISET-2 comes from reading the installed `@expo/ui`.
- Line numbers below are at `e7a5a5ed`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a time format saved outside the presets shows as a choice on the phone, as on desktop and web;
- both settings specs match the apps, and each rule in them has one home;
- a test fails when a phone palette, a boot color, or a syntax color drifts from its theme;
- the color theme playbook names every place that a new theme touches;
- the phone's Day starts at conversion is tested on a 12-hour and a 24-hour clock.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- new themes, new presets, and a Custom option for time;
- the phone's `background`, `codeBackground`, and `border` colors;
- the settings checks by hand that earlier tasks left in `tasks/DEFERRED.md`.

### Should-fix

- ISET-1. Spec violation, Should-fix: the spec calls the phone's format choices buttons, and they are menu pickers.
  Decision: fixed by item 2.
  - `INTERFACE-SETTINGS.md:214` (§Mobile App): "The format choices are buttons, not selects."
    `apps/mobile/src/components/timestamp-format-choices.tsx:66` draws a `MenuPicker` since `01165e32`.
  - The phone's assistant answers from this spec, so the wrong line reaches users.
- ISET-2. Spec violation, Should-fix: a time format saved outside the presets has no choice on the phone, and the spec
  describes neither host.
  Decision: fixed by item 1.
  - The setting takes any valid pattern (`libs/app/src/lib/settings-interface.ts:104-107`), and the assistant can save
    one, such as `HH:mm:ss`.
  - Desktop and web add the saved pattern as its own option
    (`libs/settings-react/src/lib/interface-controls/timestamp-format.tsx:45-47`).
    The phone offers Default and the two presets only (`timestamp-format-choices.tsx:34-38`).
  - On Android the picker then shows an empty value: `Picker.android.tsx` in `@expo/ui` falls back to `""`.
    On iOS the selection matches no SwiftUI tag, and what that shows is unconfirmed.
- ISET-4. Improvement, Should-fix: the phone palettes depart from the playbook in GitHub Dark's surface and in the light
  themes' error red.
  Decision: fixed by item 3, per questions 1 and 2.
  - `ADD-COLOR-THEME.md:170` takes `surface` from `--color-bg` and accents from the matching `--color-*`.
  - `apps/mobile/src/colors.ts:97`: GitHub Dark's `surface` is `#151b23`; its `--color-bg` is `#0d1117`.
  - `colors.ts:32` and `:65`: `danger` is `--color-red-2` in both light themes. Desktop's error text is `--color-red`
    (`scheme-light.css:16`).
  - Every other `surface`, `text`, `muted`, `link`, `danger`, `success`, and `syntax` value matches its theme.
- ISET-5. Improvement, Should-fix: the color theme playbook misses a layer, the help regeneration, and a phone check,
  and has a stale snippet.
  Decision: fixed by item 5.
  - The assistant's own theme lists (`libs/ai/src/lib/settings-changes.ts`, `INTERFACE_LIGHT_THEMES` and
    `INTERFACE_DARK_THEMES`) are not named, though a test pins them.
  - The Spec step (`ADD-COLOR-THEME.md:176`) does not say to run `bun run gen:help`, without which `check:docs` fails.
  - The snippet (`:140`, `:145`) types the registries `Record<string, string>`. The code uses `satisfies`, which keeps
    the theme ids narrow.
  - The Verify block (`:180`) covers web and desktop only.
- LSET-4. Improvement, Should-fix: the phone's 12-hour Day starts at conversion is untested.
  Decision: fixed by item 7.
  - `apps/mobile/src/components/settings-learning.tsx`, `DayStartInput`, converts the hour by hand in three places.
    A slip at 12 AM or 12 PM moves the learning day by twelve hours.
  - `settings-learning.test.tsx` has no Day starts at case.

### Later

- ISET-3. Spec violation, Later: the phone's motion setting reaches more than the spec says.
  Decision: fixed by items 2 and 6.
  - `INTERFACE-SETTINGS.md:211` names the lesson card only. The template editor's rows follow the setting too
    (`apps/mobile/src/components/draggable-row.tsx:55`).
  - `draggable-row.tsx:7` imports `useReduceMotion` from the lesson card's file.
- ISET-6. Improvement, Later: the parity checks stop short of the phone palettes, the boot fallback, the desktop window
  defaults, and syntax coverage.
  Decision: fixed by items 3 and 4.
  - The phone's test checks only that each theme id has a palette (`settings-interface.test.tsx:130`).
  - No test holds the fallback colors in `theme-boot.js:36`, the window defaults in `apps/electron/src/ui-prefs.ts`
    (`getDefaultSurfaceColor`, `getDefaultSymbolColor`), or a theme's `--fg-syntax-*` set.
    A missing syntax color falls back to GitHub's without a sign.
- ISET-7. Improvement, Later: the spec does not point at the other writers of the interface settings.
  Decision: fixed by item 2.
  - `INTERFACE-SETTINGS.md:17` names the settings screen only. The toggle hotkeys (HOTKEYS.md) and the assistant
    (ASSISTANT-SETTINGS-CHANGES.md) also save these settings.
- ISET-8. Improvement, Later: residue around the one write path and the atom map.
  Decision: fixed by item 6.
  - `apps/design-system/src/components/theme-select.tsx` sets the atoms and patches the row itself, which bypasses the
    INVARIANT at `use-interface-setting-write.ts:24` and has no rollback.
  - `libs/app-react/src/lib/hooks/use-global-sync.ts` sets six atoms with six setters beside `setInterfaceSettingAtoms`,
    so a new field would not reach the UI and nothing would say so.
  - `ColorThemePicker` takes an `atom` that `INTERFACE_SETTING_ATOMS[field]` already gives.
  - `libs/core-react/src/lib/atoms.ts:9-10` start the two format atoms at a literal `"locale"`, beside neighbors that
    start at `DEFAULT_INTERFACE_SETTINGS`.
  - `libs/core-react/README.md` points at `agents/LAYOUT.md` for interface settings, which that guide does not cover.
- LSET-5. Improvement, Later: the Unlimited-off numbers repeat the first-setup defaults with nothing tying them.
  Decision: fixed by item 7.
  - `libs/settings-react/src/lib/learning-form.ts:4` against `DEFAULT_LEARNING_SETTINGS.dailyLimits`.
    Learn starts unlimited, so its 200 has no twin.
- LSET-6. Improvement, Later: residue on the web today's-totals path.
  Decision: fixed by item 8.
  - `calculateTodaysReviewTotals` is `async` with no `await` (`libs/srs/src/lib/reviews.ts:117`), and its result type
    unwraps the promise again (`:155`).
  - `getSettings` and `getTodaysReviewTotals` (`libs/db-sqlite/src/lib/reviews.ts:74`) parse the settings, and
    `calculateTodaysReviewTotals` parses them once more (`:121`).
    The report would drop the second parse, but that one turns optional fields into set ones.
    The third is the needless one.
- LSET-7. Improvement, Later: the learning document id is defined twice in `koloda`.
  Decision: fixed by item 9.
  - `crates/koloda/src/repo/sync/repair.rs:28` `LEARNING_ID` repeats `LEARNING_SYNC_ID` (`repo/settings.rs:19`), which
    `apply.rs`, `join.rs`, and `backfill.rs` use.
- LSET-8. Improvement, Later: the test that the resolved learning schema has no defaults survives most regressions.
  Decision: fixed by item 7.
  - `libs/app/src/lib/settings-learning.test.ts:126` parses `{}`, which `defaults` alone rejects.
- LSET-9. Improvement, Later: three sentences of the learning spec restate rules that have another home.
  Decision: fixed by item 10.
  - All in LEARNING-SETTINGS.md §Daily Limits: "Saving with such a value is rejected…" (§Editing and Saving),
    "They shape lesson init defaults." (§Relationships), and "Total still clamps counted remaining room…"
    (LESSON-SESSION.md (§Default Amounts)).

### Resolved deferred entries

None.

## Open questions

- [x] 1. ISET-4: does GitHub Dark on the phone keep its lighter surface? — Yes, as a documented exception (human,
  2026-12-26).
  The rule would make the surface `#0d1117` on a background of about `#0b0e13`. Settings groups have no border on the
  phone, and their contrast with the background would fall from 1.09 to 1.02, so they would all but disappear.
  Atom One Dark, which follows the rule, has 1.10.
- [x] 2. ISET-4: does error text in the phone's light themes keep `--color-red-2`? — Yes, and the playbook says so
  (human, 2026-12-26).
  In Atom One Light, `--color-red` on the surface has a contrast of 3.5, below the 4.5 that small text needs;
  `--color-red-2` has 5.5. In GitHub Light the two reds are nearly the same.

## Plan

- [x] 1. Show a saved time format on the phone (ISET-2)
  Goal: a time pattern outside the presets shows as its own choice, selected, on the phone.
  - `useTimestampFormat` says which saved pattern needs its own choice, and both hosts read it from there.
  - INTERFACE-SETTINGS.md (§Date and Time Format) says that such a pattern shows as its own option.
  - `bun run gen:help` runs after the spec change.
  Constraints: the desktop and web select does not change. The time choices get no Custom option.
  Done when: a phone test with a stored `HH:mm:ss` finds that choice selected, and choosing 24-hour saves `HH:mm`;
  `bun run check:changed` and `bun run check:docs` pass.
  Manual verify, on the phone: after the assistant sets times to show seconds, Settings → Interface shows `HH:mm:ss`.
  Commit: Show a saved time format outside the presets on the phone
  Depends on: none

- [x] 2. Match the interface settings spec to the phone (ISET-1, ISET-3, ISET-7)
  Goal: INTERFACE-SETTINGS.md says what the apps do.
  - §Mobile App loses "buttons, not selects" and keeps when the custom pattern saves.
  - Its motion bullet names the template editor's rows: with motion suppressed, rows that make room jump.
  - §What it is says that the toggle hotkeys and the assistant also change these settings, with pointers.
  - `bun run gen:help` runs after the change.
  Constraints: spec and generated help only.
  Done when: `bun run check:docs` passes.
  Commit: Match the interface settings spec to the phone
  Depends on: 1

- [x] 3. Hold the phone palettes to the desktop themes (ISET-4 per questions 1 and 2, ISET-6)
  Goal: a phone test compares each palette with its theme's CSS, and the two exceptions are written down.
  - The test compares `surface`, `text`, `muted`, `link`, `danger`, `success`, and every `syntax` color.
  - `ADD-COLOR-THEME.md` says that `danger` is `--color-red-2` in light themes and `--color-red` in dark ones.
  - A WHY in `colors.ts` says why GitHub Dark's surface is lighter; the test names that one exception.
  - `apps/mobile/project.json` lists the theme files as inputs of `test`.
  Constraints: no color changes. The colors that the phone mixes itself stay out of the test.
  Done when: the test fails when a palette value or a theme token changes alone; `bun run check:changed` passes.
  Commit: Hold the phone palettes to the desktop themes
  Depends on: none

- [x] 4. Hold the boot, window, and syntax colors to the themes (ISET-6)
  Goal: `settings-interface-parity.test.ts` covers the three remaining copies.
  - The fallback colors in `theme-boot.js` and the defaults in `ui-prefs.ts` equal the default themes' colors.
  - Each theme sets exactly the `--fg-syntax-*` tokens that `utilities.css` maps.
  - `libs/app/project.json` lists the new files as inputs of `test`.
  Constraints: tests and Nx inputs only.
  Done when: each new case fails on a changed copy; `bun run check:changed` passes.
  Commit: Hold the boot, window, and syntax colors to the themes
  Depends on: none

- [x] 5. Complete the color theme playbook (ISET-5)
  Goal: `ADD-COLOR-THEME.md` names every place that a new theme touches.
  - Step 7 and the checklist gain the assistant's lists in `settings-changes.ts` and `bun run gen:help`.
  - The snippet uses `satisfies Record<string, string>`.
  - The Verify block gains a phone path: pick the theme, then look at a screen and a code block.
  Constraints: this guide only.
  Done when: `bun run check:docs` passes.
  Commit: Complete the color theme playbook
  Depends on: 3

- [x] 6. Send every interface settings write and read through one path (ISET-3, ISET-8)
  Goal: the residue around the write hook and the atom map is gone.
  - The design system's theme select calls the hook's `write` for the scheme and then for the theme.
  - `useGlobalSync` passes the saved row, without the language, to `setInterfaceSettingAtoms`.
  - `ColorThemePicker` loses its `atom` prop, and the format atoms start at `DEFAULT_INTERFACE_SETTINGS`.
  - `useReduceMotion` moves to its own file in `apps/mobile/src`.
  - The `libs/core-react` README points at INTERFACE-SETTINGS.md.
  Constraints: no visible change. The language still comes from the device (§Language).
  Done when: a test shows that a saved row reaches every interface atom but the language;
  `bun run check:changed` passes.
  Commit: Send interface settings through one write path and one atom map
  Depends on: none

- [x] 7. Test the learning settings' edges (LSET-4, LSET-5, LSET-8)
  Goal: three gaps in the tests are closed.
  - Phone, 12-hour clock: hour 12 saves `00:mm` in AM and `12:mm` in PM, and switching `00:30` to PM saves `12:30`.
    One case covers the 24-hour clock.
  - The Unlimited-off numbers of Total, New, and Review equal the first-setup numbers.
  - The resolved learning schema rejects a full value with any one key removed.
  Constraints: tests only. If a new case finds a bug, stop and report it.
  Done when: `bun run check:changed` passes.
  Commit: Test the learning settings' edges
  Depends on: none

- [x] 8. Compute today's totals synchronously on the web (LSET-6)
  Goal: `calculateTodaysReviewTotals` takes resolved settings, parses nothing, and returns its result directly.
  - `libs/srs` then has no use for `@koloda/settings` and drops the dependency.
  Constraints: a missing learning row still fails with `db.get`. The desktop does not change.
  Done when: `bun run check:changed` passes.
  Commit: Drop the needless await and parse from today's totals
  Depends on: none

- [x] 9. Define the learning document id once (LSET-7)
  Goal: `repair.rs` uses `LEARNING_SYNC_ID`, and `LEARNING_ID` is gone.
  Constraints: `crates/koloda` only.
  Done when: `bun run check:changed` passes.
  Commit: Define the learning document id once
  Depends on: none

- [x] 10. Give each daily limit rule one home (LSET-9)
  Goal: LEARNING-SETTINGS.md (§Daily Limits) loses the three restated sentences and keeps one pointer to
  LESSON-SESSION.md (§Default Amounts).
  - `bun run gen:help` runs after the change.
  Constraints: no rule is lost; each one stays in the section named under LSET-9.
  Done when: `bun run check:docs` passes.
  Commit: Give each daily limit rule one home
  Depends on: none

Item 1 fixes a bug already on `main`, so its commit carries `Escapes: 63329b50`.

## Outcome

All fourteen findings are fixed. No color changed: ISET-4 became two documented exceptions, per questions 1 and 2.

- The phone shows a time format saved outside the presets as its own choice. One hook decides that for both hosts.
- INTERFACE-SETTINGS.md matches the phone and names the other writers; LEARNING-SETTINGS.md no longer repeats three
  rules.
- Tests hold the phone palettes, the boot fallback, the desktop window defaults, and each theme's syntax colors to the
  theme files. The color theme playbook names every place that a new theme touches.
- Web and desktop apply the saved interface settings through `setInterfaceSettingAtoms`, and the design system's theme
  select saves through the write hook.
- The phone's Day starts at conversion was right and is now tested, as are the Unlimited-off numbers and each field of
  the resolved learning schema.
- Today's totals parse the settings once less, and `libs/srs` no longer depends on `@koloda/settings`.
  LSET-6 differs from the report's fix; its entry says why.
- `koloda` defines the learning document id once.

Checks: the steps of `bun run check:changed` passed on `92787e74`; after it, only a test comment changed.
The `settings` and `first-setup` e2e specs passed on web and desktop (8 tests).
The agent's self-review found one overlong comment, now wrapped; no independent review ran.
No phone build and no design system app ran. Those checks by hand are in `tasks/DEFERRED.md`.

Spec: docs/specs/INTERFACE-SETTINGS.md, docs/specs/LEARNING-SETTINGS.md
Review: blocking 2 (FUNCTIONAL-SPECIFICATIONS §One home per rule: INTERFACE-SETTINGS restated how the template editor's rows move with motion suppressed, which TEMPLATES holds; TESTING §One home per behavior: only a phone test covered the shared hook's own option for a saved time format), nit 2 (CODE-DOCUMENTATION `// WHY`: a false reason for a redundant Nx input of the phone's tests; item 5: the phone README's device check listed the themes by name), all fixed after landing; out of scope 1 (Atom One Dark's error text has a contrast of 4.38 on its surface)
Change rounds: 0

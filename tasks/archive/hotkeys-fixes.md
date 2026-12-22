# Hotkeys fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/HOTKEYS.md, docs/specs/ENTRIES.md, docs/specs/CARDS.md, docs/specs/LESSONS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about keyboard shortcuts from the audit round of 15-21 Dec 2026.

- The seven findings (HK) come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 3.
  They were audited at `51e2765a`.
- Triage read the cited code again at `973bd026`, where this task branches; all seven still hold.
  Throwaway component tests on the real hotkey engine reproduced HK-1, HK-2, and HK-3.
- Line numbers below are at `973bd026`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- a tag still being typed is saved with the card when the user submits or saves by hotkey;
- a letter bound to Close popover types in a select's search instead of closing the list;
- Close popover closes the tag suggestions, and the next press closes the dialog;
- the hotkeys spec names every place Submit text field and the fixed keys act, and what wins on a desktop history key;
- the phone's assistant can read in the hotkeys topic that the phone has none;
- a test fails if any navigation hotkey stops working.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- new hotkeys, new defaults, and the hotkeys settings screen;
- the unrun phone check of a link to the hotkey settings (`tasks/DEFERRED.md`, `apps/mobile`), a known handoff.

### Must-fix and Should-fix

- HK-1. Risk, Must-fix: the submit hotkey drops a tag that is still being typed.
  Decision: fixed by item 2, with a narrower rule than the report's.
  - ENTRIES.md §Adding Entries (`:88`): "Typed text becomes tags on a space, Enter, or leaving the input."
  - `libs/srs-react/src/lib/cards/card-tags-field.tsx:91-102` commits typed text on Enter only; a blur (`:152`) and a
    picked suggestion commit it too.
    The WHY at `:88-90` says the app's submit hotkey "then sees the committed tag", which holds only for a submit
    binding on Enter. The defaults are `Mod+E` and `Mod+S`.
  - Add dialog, reproduced: with "nouns" typed, `Mod+E` (`add-card.tsx:68-76`) adds the card with no tags. The focus
    then moves to the first field (`:64`), which blurs the input and puts "nouns" on the next card's draft.
  - Card details, reproduced: with only a tag typed, `Mod+S` (`libs/ui/src/lib/primitives/form/form.tsx:108-115`) does
    nothing, since the form is not dirty. With another field changed, it saves without the tag.
    Clicking Save works, since the click blurs the input.
  - The report proposes to commit on any key with Ctrl, Meta, or Alt. That would also end the tag on `Ctrl+A`,
    `Ctrl+V`, `Ctrl+Backspace`, a lone Ctrl press, and AltGr characters.
    Item 2 commits only on the Submit text field and Save bindings.
  - Introduced by `850dabc2`.
- HK-2. Spec violation, Should-fix: a select's Close popover listener ignores the text-field rule.
  Decision: fixed by item 1.
  - HOTKEYS.md §Key Bindings (`:191-195`): in a text field a hotkey fires only through a binding with a modifier or
    Escape; bound to a letter, "the key types as usual".
  - `useSelectHotkeys` (`libs/ui/src/lib/primitives/select/select-behavior.tsx:65-89`, match at `:69`) closes the list
    on any `ui.close` match, whatever the target.
    Reproduced: with Close popover on `Q`, typing "q" in a select's search closes the list.
  - Focus forward and backward (`:58-59`) go through `useAppHotkey`, which follows the rule. So does the assistant's
    mention list, with a check of its own (`libs/ai-react/src/lib/ai-chat-prompt-input.tsx:136-138`).
  - No test can see it: the `libs/ui` stub binds Close to Escape (`libs/ui/src/test-setup.ts`), and so does
    `select-hotkeys.test.tsx:15`.
  - The listener came with `8cd5d0c5`; `8d1b6205` brought the rule to `useAppHotkey` and missed it.
- HK-6. Improvement, Should-fix: the phone's assistant gets the whole hotkey catalog with no word that the phone has no
  hotkeys.
  Decision: fixed by item 5.
  - `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`: the mobile corpus keeps each spec's `## Mobile App` section.
    HOTKEYS.md has none, so its topic reads there as if the shortcuts worked.
  - Only `docs/help/mobile/APP-MAP.md:11` and LESSONS.md §Mobile App ("There are no lesson hotkeys.") say otherwise.
- HK-7. Improvement, Should-fix: no test catches several keys that could stop working.
  Decision: fixed by items 1, 2, and 6.
  - No test presses Statistics `S` or Assistant `A` (`libs/app-react/src/lib/hooks/use-app-hotkeys.ts:41-46`,
    `:71-76`). `use-app-hotkeys.test.tsx` covers the two toggles only (`:71`, `:86`), and both `hotkeys.spec.ts` press
    only `t`, `p`, `d`, `h`, and `Control+,`.
  - No test presses Space or a grade key while the auto-focused Continue has focus. The e2e case for that focus
    (`lesson-controls.spec.ts`, "focuses Continue on each card without a type field") clicks with the mouse, and the
    keyboard case focuses the dialog first.
  - `card-tags-field.test.tsx` presses no hotkey with text typed.
  - The text-field rule is tested on a `<textarea>` only
    (`libs/core-react/src/lib/hooks/use-app-hotkey.test.ts:97-110`), while the assistant's prompt is a contenteditable
    (`libs/ui/src/lib/primitives/form/token-field.tsx`).

### Later

- HK-3. Spec violation, Later: Close popover does not close the tag suggestions list.
  Decision: fixed by item 3.
  - HOTKEYS.md §Interface (`:83`): "Closes the open dialog, popover, or mention list, the same as Escape."
  - The suggestions popover (`card-tags-field.tsx:156-160`) has no Close handler, unlike the select and the mention
    list.
  - Reproduced in card details and in the add dialog: `Alt+C` leaves the list open. In the add dialog, the dialog and
    its draft stay too, so nothing is lost. Escape closes only the list, as it should.
  - Introduced by `850dabc2`.
- HK-4. Spec violation, Later: the spec does not say what happens when a hotkey shares a desktop history key.
  Decision: fixed by item 5, in the spec, per question 1.
  - HOTKEYS.md says both actions fire for a desktop zoom key (`:12`) and a lesson key (`:19`).
    §Desktop History Keys (`:138-148`) is silent.
  - `apps/electron/src/window.ts:103-119` prevents `Alt+Left` and `Alt+Right` (`Cmd+[` and `Cmd+]` on macOS) in
    `before-input-event`, so the page never sees them. A hotkey bound there never fires on the desktop, and the
    desktop's recorder cannot record it.
  - Validation accepts such a binding (`libs/app/src/lib/settings-hotkeys.ts`), for example one set on the web.
- HK-5. Spec violation, Later: the Submit text field row and the fixed keys list are behind the code.
  Decision: fixed by items 4 and 5, per question 2.
  - HOTKEYS.md `:78` leaves out the lesson setup form (`libs/srs-react/src/lib/lessons/lesson-init.tsx:24-31`), which
    LESSONS.md §Hotkeys names.
  - §Scope (`:16-19`) names only the lesson dialog's fixed keys. A card preview binds Enter and Space too
    (`libs/srs-react/src/lib/cards/card-preview.tsx`, `SUBMIT_KEYS`).
  - CARDS.md §Card Preview: a preview behaves "the same way a lesson does", submit included. A lesson submits a typed
    answer with Submit text field; the preview takes only Enter there.
    `d395a34f` gave the preview the lesson's Enter and Space and left this one out.

### Resolved deferred entries

None. The report listed none for this area.

## Open questions

- [x] 1. HK-4: should the hotkeys settings warn about a binding on a desktop history key? — No. The spec says that the
  history key wins. The settings do not warn about zoom or lesson keys either, and the desktop cannot record the key.
- [x] 2. HK-5: should a card preview take Submit text field (`Mod+E`) for a typed answer? — Yes. CARDS.md already
  promises the lesson's behavior, and the change is one registration.

## Plan

- [x] 1. Type a letter bound to Close in a select's search (HK-2)
  Goal: the select's close listener follows the text-field rule.
  - `libs/ui/src/lib/core/hotkeys.ts` gains a matcher that is true for a key that matches a binding and holds Ctrl, Alt,
    or Meta, or is Escape. It is the rule of `isChord` in `use-app-hotkey.ts`, for a listener outside `useAppHotkey`.
  - `useSelectHotkeys` uses it while the search input has focus, and `matchesAnyHotkey` elsewhere, so a letter still
    closes the list from its options. The event's target does not tell: Autocomplete dispatches each key of the search
    again on the list.
  - Test in `select-hotkeys.test.tsx`: with Close on a letter, the letter in the search keeps the list open, and in a
    select without a search closes it. Escape and a chord close it from the search.
  Constraints: `ai-chat-prompt-input.tsx` keeps its own check.
  Done when: the new test fails on the old code and passes; the `ui` tests and `bun run check:changed` pass.
  Commit: Type a letter bound to Close in a select's search
  Depends on: none

- [x] 2. Save the tag being typed when a hotkey submits (HK-1)
  Goal: `handleKeyDownCapture` (`card-tags-field.tsx`) also commits the typed text on a key that matches `ui.submit` or
  `form.submit` through item 1's matcher. The key still reaches the app, whose hotkey then reads the committed tag.
  - Correct the WHY comment.
  - Tests on the real hotkey engine: in `add-card.test.tsx`, `Mod+E` with a tag typed adds the card with it. In
    `card-details.test.tsx`, `Mod+S` with only a tag typed saves it.
    In `card-tags-field.test.tsx`, `Ctrl+A` leaves the typed text alone.
  Constraints: Enter, blur, and picking a suggestion do not change. No commit on other chords.
  Done when: the first two tests fail on the old code and all pass; the `srs-react` tests and `bun run check:changed`
  pass.
  Commit: Save the tag being typed when a hotkey submits
  Depends on: 1

- [x] 3. Close the tag suggestions with Close popover (HK-3)
  Goal: while the suggestions are open, a Close popover chord in the tags input closes them, keeps the typed text, and
  stops there, so the dialog around it stays open. With the list closed, the key acts as before.
  - Tests in `add-card.test.tsx`: `Alt+C` closes the list and keeps the dialog and its draft; a second `Alt+C` closes
    the dialog. One in `card-details.test.tsx`: `Alt+C` closes the list.
  Constraints: a plain Escape stays with the ComboBox, also when Close is bound to Escape; the handler must not answer
  its own dispatched Escape.
  Done when: the new tests fail on the old code and pass; the `srs-react` tests and `bun run check:changed` pass.
  Commit: Close the tag suggestions with Close popover
  Depends on: 1, 2

- [x] 4. Submit a typed preview answer with Submit text field (HK-5, per question 2)
  Goal: `CardPreview` registers `ui.submit` as `lesson-studying.tsx` does, only while it is open and a text field has
  focus.
  - Test in `card-preview.test.tsx`: `Mod+E` in the type field submits, and a closed preview does not take the
    key.
  Constraints: Enter and Space do not change.
  Done when: the new test fails on the old code and passes; the `srs-react` tests and `bun run check:changed` pass.
  Commit: Submit a typed preview answer with Submit text field
  Depends on: none

- [x] 5. Bring the hotkeys spec up to date with the apps (HK-4, HK-5, HK-6)
  Goal: in HOTKEYS.md:
  - §Interface: the Submit text field row names the lesson setup form and the card preview.
    The Close popover row names the select list and the tag suggestions.
  - §Scope: a card preview's Enter and Space are fixed keys too, pointing at CARDS.md §Card Preview.
  - §Desktop History Keys: on the desktop the history key wins, so a hotkey bound to the same key does not fire there
    and cannot be recorded there. Validation does not warn, per question 1.
  - A short `## Mobile App` section: the phone has no hotkeys and no hotkeys settings.
    No other section points at it, since the desktop help leaves it out.
  - Run `bun run gen:help`.
  Constraints: docs and the generated help only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Bring the hotkeys spec up to date with the apps
  Depends on: 3, 4

- [x] 6. Test the hotkeys no test pressed (HK-7)
  Goal:
  - `use-app-hotkeys.test.tsx`: one table case per navigation hotkey, all seven, that presses its default key and
    checks the route.
  - `use-app-hotkey.test.ts`: the text-field table runs on a contenteditable as well. jsdom does not implement
    `isContentEditable`, so the test defines it on the element.
  - Both `lesson-controls.spec.ts`: on the second card of the Continue focus case, Space submits and `3` grades, with
    no click and no focus call.
  Constraints: tests only. The two e2e specs stay twins.
  Done when: dropping the `S` or `A` registration fails a test; the `app-react` and `core-react` tests and
  `bun run check:changed` pass; the e2e specs typecheck. Running them needs the human's approval.
  Commit: Test the hotkeys no test pressed
  Depends on: none

Items 1 to 4 fix bugs already on `main`, so their commits carry `Escapes:`: `8cd5d0c5` for item 1, `850dabc2` for items
2 and 3, `d395a34f` for item 4.

## Outcome

All seven findings are settled.

- The submit and save hotkeys save a tag that is still being typed. Other chords leave the typed text alone.
- Close popover closes the tag suggestions first, and the dialog around them on the next press.
- A letter bound to Close popover types in a select's search.
  The check reads the focus: the event's target, which the report proposed, does not work, since Autocomplete
  dispatches each key of the search again on the list.
- A card preview takes Submit text field for a typed answer, as a lesson does.
- HOTKEYS.md names the lesson setup form, the card preview, and the tag suggestions, says that a desktop history key
  wins over a hotkey, and says that the phone has no hotkeys.
- Tests press all seven navigation hotkeys, run the text-field rule on a contenteditable, and drive a lesson card by
  keyboard while Continue has focus.

Checks: the new tests for items 1 to 4 failed on the old code, and the navigation cases failed with the `S` and `A`
registrations dropped.
`bun run check:changed` passed on the tip before Archive.
The web `lesson-controls.spec.ts` passed; its desktop twin was only typechecked.
The agent's self-review found nothing to change; no independent review ran.
The web checks by hand and the desktop spec are a handoff in `tasks/DEFERRED.md`.

Spec: docs/specs/HOTKEYS.md
Review: not run
Change rounds: 0

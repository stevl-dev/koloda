# Assistant writes fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, agents/ADD-ASSISTANT-TOOL.md, agents/ADD-HOST-COMMAND.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md, docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/MOBILE-HOST.md, crates/koloda/tests/repo-cases/README.md, libs/ai/README.md, libs/assistant-react/README.md, apps/electron/IPC.md, agents/RUST.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Keep every change the assistant says it saved, and never offer an added card twice.

- ASST-1 to ASST-5 come from the audit report `tmp/audits/assistant-writes.md`, which audited `3d155595` on
  24 December 2026.
- LSET-3 is a deferred entry in `tasks/DEFERRED.md` (§libs/assistant-react) with the same cause as ASST-1.
- Triage read the cited code again at `74b96874`; all six hold.
  It ran no test.
- The audit reproduced ASST-1 to ASST-5 with failing tests, on no real provider and in no running app.
- Line numbers below are at `74b96874`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- two settings changes made at once are both kept, as is a change that sync brings in meanwhile;
- a settings change that fails leaves every setting as it was, whatever else was saving;
- proposed cards and Undo show even when a provider repeats its tool-call ids;
- a deck the assistant was creating at Stop is in the deck list at once;
- a clone never offers a card that its source was adding;
- a template with a field titled `constructor` can take proposed cards.

## Scope

In: every finding below.
Out:

- the settings screens, which still save a whole row: the user saves what the form shows;
- the other handoff entries of the assistant in `tasks/DEFERRED.md`, except the engine reset that question 4 adds to
  item 4.

### Should-fix

- ASST-1. Spec violation, Should-fix: two `change_settings` calls in one model step lose one of the changes.
  Decision: fixed by items 1 and 2, per question 1.
  - ASSISTANT-SETTINGS-CHANGES.md §Relationships: "every setting in the call changes, or none does".
  - A call reads the whole row, changes its field, and writes the whole row back
    (`libs/ai/src/lib/assistant-tool-executor.ts:250-277`).
    The AI SDK (`ai` 7.0.126) runs the tool calls of one step at once, so both read before either saves, and the later
    save puts the other's old value back.
  - Both rows say saved and offer Undo.
    Measured: new cards 20 to 30 and day start 05:00 to 04:00 ended as 20 and 04:00.
  - When a call's interface save fails, putting its learning row back (`libs/ai/src/lib/settings-changes.ts:117-137`)
    also removes what the other call saved.
  - Introduced by `aaf53e52`.

### Later

- LSET-3. Risk, Later: a settings change and its Undo overwrite a sync that lands between their read and their save.
  Decision: fixed by item 2, per question 1.
  - The old value then syncs to the other devices as a local change.
    Undo has the same read and save (`libs/assistant-react/src/lib/ui/use-undo-settings-change.ts:33-46`).
  - `patch_settings` cannot replace them: its `null` deletes the key and the schema refills the default, so "no limit"
    would become the default limit.
- ASST-2. Risk, Later: a provider that repeats tool-call ids across steps loses proposed cards and Undo.
  Decision: fixed by item 3.
  - A run skips a call whose id it already has (`libs/assistant-react/src/lib/state/conversation-run-tools.ts:32`), and
    the result lands on the older row (`:48-63`).
  - With `list_decks` as `call_0` in step 1 and `propose_cards` as `call_0` in step 2, no card shows, though the model
    is told they were accepted.
  - Providers make ids unique within one response only.
    That a server Koloda users reach repeats them is not confirmed.
- ASST-3. Risk, Later: after Stop, a deck that was still being created can stay out of the deck list for up to a minute.
  Decision: fixed by item 4.
  - `notifyAddDeckStillRunning` looks for a call with status `running`
    (`libs/assistant-react/src/lib/runs/add-deck-query-invalidation.ts:48-56`).
    Stop closes the run's calls in the store first (`use-assistant-session.ts:79`) and stops the engine after (`:86`).
  - A suspend closes them first too (`use-assistant-engine-host.ts`, `interruptAllStreamingRuns`), and a phone app goes
    on afterwards.
  - The user may ask again and get two decks.
  - Introduced by `4b5f5e0e`.
- ASST-4. Risk, Later: a conversation cloned while its cards are being added offers those cards again.
  Decision: fixed by item 5, per question 2.
  - Clone copies the `pending` status (`libs/assistant-react/src/lib/state/conversation-actions.ts:206-251`), and only
    the source gets the result (`libs/assistant-react/src/lib/ui/use-proposed-cards.ts:44-48`).
  - A restart turns the clone's pending cards idle, so adding them puts a second copy in the deck.
- ASST-5. Improvement, Later: `propose_cards` mishandles two kinds of field titles
  (`libs/ai/src/lib/assistant-tools.ts`, `lookupProposedFieldText`).
  Decision: the first part fixed by item 6; the second skipped, per question 3.
  - A field titled `constructor`, or another name every object inherits, fails every call for its template with
    `TypeError: exact.trim is not a function`.
  - Two fields with one title get the same text, even when the model sent each by its id, because the text is stored by
    title. The user sees it in the table before adding.

## Open questions

- [x] 1. How should the settings changes stop overwriting each other (ASST-1, LSET-3)? — with one new settings write
  that takes only the changed values, `null` included, and applies them to all touched rows in one transaction, on all
  three hosts.
  Running the changes one after another in `libs/ai` was rejected: on the desktop, Undo runs in the window and the tool
  in the main process, so those two could still collide, and LSET-3 would stay open.
- [x] 2. What should Clone do while cards are being added (ASST-4)? — it is disabled until the add finishes.
- [x] 3. Should proposed text be stored by field id, so two fields with one title get their own text (ASST-5)? — no.
  `get_deck_cards` also gives cards by title, so the model cannot tell such fields apart anyway, and the user sees the
  text before adding.
- [x] 4. Should this task also take the deferred engine reset in `use-assistant-session.test.tsx`, which fails in some
  file orders (`tasks/DEFERRED.md` §libs/assistant-react)? — yes, inside item 4.

## Plan

- [x] 1. Add a settings write for single values
  Goal: a repo function and host command, `set_settings_values`, that sets given values in the settings rows and leaves
  the rest of each row as stored.
  Constraints:
  - Follow `agents/ADD-HOST-COMMAND.md`; the Rust function sits beside `patch_settings` in
    `crates/koloda/src/repo/settings.rs`, and its web twin in `libs/db-sqlite/src/lib/settings.ts`.
  - The argument is a list of `{ name, path, value }`, where `path` is a list of keys and `value` may be `null`, which
    is stored as `null`.
  - It returns the old value of each entry, in order, as read inside the transaction.
  - One transaction covers every row: each is read normalized, changed, validated whole, and written.
    If any row is missing or invalid, nothing is written.
  - A row whose values all match already is not written and captures nothing for sync.
  - Write through `write_generic_settings`, so sync captures only the changed learning groups and AI profiles stay as
    they are.
  - `sync: true` and `Renderer`, as `set_settings` has: Undo calls it from the window.
  - Add the `Queries` entry on every host, `apps/design-system` included.
  Done when: shared repo cases cover a `null` value, values in both rows, a missing row, and the returned old values;
  each host's own tests cover two overlapping writes to one row, and an invalid value in the second row that leaves the
  first as it was; a Rust test covers that only the changed groups are captured; `bun run check:host-types` passes.
  Commit: `Add a settings write that sets single values`
  Depends on: none
- [x] 2. Save assistant settings changes and Undo with it
  Goal: `change_settings` and its Undo send only the values they change, in one write (ASST-1, LSET-3).
  Constraints:
  - `AssistantToolDataSource.setSettings` becomes a call to the new write, bound in the three host binders
    (`apps/web/src/app/ai-runtime.ts`, `apps/electron/src/ai-ipc.ts`, `apps/mobile/src/host/ai-runtime.ts`).
  - The recorded old values are the ones the write returns, and a value that already matched is left out of the result.
  - Keep the checks on the value's shape and on the default preset and template, and the cancel check right before the
    write.
  - `onSettingsSaved` still fires once per saved change, and not when nothing changed.
  - Remove `applySettingsValues`, `readSettingsValue`, and `saveSettingsRows` where nothing uses them any more.
  - Update ASSISTANT-SETTINGS-CHANGES.md §Changing Settings: learning and interface are saved together, not one after
    the other.
  - Remove the LSET-3 entry from `tasks/DEFERRED.md`.
  Done when: a test on the web app's own database runs two `change_settings` calls at once, as the AI SDK runs the calls
  of one step, and both changes are stored; the same with one call failing keeps the other's change and none of its own;
  a test shows that the tool and Undo write only the values they change; the Undo tests pass on web and phone.
  Commit: `Keep both settings when the assistant changes two at once`, with the body line `Escapes: aaf53e52`
  Depends on: 1
- [x] 3. Give a repeated tool-call id its own row
  Goal: a call whose id an earlier step used shows as its own row, with its own result (ASST-2).
  Constraints:
  - Fix it in `libs/ai/src/lib/chat-stream.ts`, in the events sent to the app; the ids sent back to the provider stay.
  - A call, its result, and its error get the same new id.
    A call repeated within one step is still skipped, as `addToolCall` does today.
  Done when: a test streams three steps whose calls share one id, one of them failing, and each call and its result get
  an id of their own, which is what the run finds its rows and cards by.
  Commit: `Show the cards of a provider that repeats tool-call ids`
  Depends on: none
- [x] 4. Refresh the deck list when a stopped run was adding a deck
  Goal: a deck written as its run ended is in the list at once, after Stop and after a suspend (ASST-3).
  Constraints:
  - Look for an `add_deck` call with neither a success nor an error text, whatever its status.
  - The refresh must land after the write; the `INVARIANT` comment on `notifyAddDeckStillRunning` says why it does for a
    finished run. Check that it holds on the phone's suspend, and refresh on return if it does not.
  - Reset the engine between the tests of `use-assistant-session.test.tsx`, and remove its entry
    from `tasks/DEFERRED.md`.
  Done when: a test presses Stop through the session while `add_deck` runs and sees the refresh; another suspends the
  app.
  Commit: `Show a deck that was being added when the run stopped`, with the body line `Escapes: 4b5f5e0e`
  Depends on: none
- [x] 5. Disable Clone while cards are being added
  Goal: a clone never holds a card whose add is still under way (ASST-4).
  Constraints:
  - Put the rule in `assistantConversationCanCloneAtom`
    (`libs/assistant-react/src/lib/state/conversation-selectors.ts`), which the web, desktop, and phone buttons all
    read, and refuse in `cloneConversationAtom` too.
  - Only runs that Clone would copy count.
  - Update ASSISTANT-CONVERSATION-LIST.md §Clone Trigger.
  Done when: tests cover Clone disabled with a pending card and enabled again once the add succeeds, is refused, or
  fails.
  Commit: `Disable Clone while proposed cards are being added`
  Depends on: none
- [x] 6. Accept proposed cards for any field title
  Goal: `propose_cards` works for a template with a field titled `constructor` (ASST-5, first part).
  Constraints:
  - Read the model's fields with `Object.hasOwn` in `lookupProposedFieldText`, by title and by id.
  - Check the other reads by field title, `generatedCardsFromProposeOutput` among them, for the same gap.
  Done when: a test proposes a card without that field and one with it, and both are accepted.
  Commit: `Accept proposed cards when a field is titled constructor`
  Depends on: none

## Outcome

All six findings are fixed, except the second part of ASST-5, which question 3 skipped.

- A settings change by the assistant writes only the values it names, in one transaction, and so does its Undo.
  Two changes made at once are both kept, as is one that sync brings in meanwhile.
  A change that fails saves nothing and leaves what another change saved.
- A tool call whose id an earlier step used gets its own id in the chat, so its row, its cards, and its Undo show.
- A deck that was being created at Stop, or when the phone app was suspended, is in the deck list at once.
- Clone is disabled while proposed cards are being added.
- `propose_cards` works for a template with a field titled `constructor`.

Checks: `bun run check:changed` passed on the tip before Archive.
The tests that the review added fail when the code they cover is broken.
At `05b4ade6`, the web specs `assistant-conversations`, `assistant-cards`, and `assistant-data-access` passed.
Neither the desktop app nor the phone ran; their checks are a handoff in `tasks/DEFERRED.md`.
No test shows the cards themselves when a provider repeats its ids; item 3's test covers the ids they are found by.

Two pieces of work are left in `tasks/DEFERRED.md` too.
Two fields with one title still get the same proposed text.
A deck that is being created while its conversation is deleted can stay out of the deck list for up to a minute.

Spec: docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md
Review: blocking 2 (item 1 Done when: Rust had no test of two overlapping writes; TESTING §Coverage: no test that a row whose values all match is left unsaved), nit 1 (TS-RUST-DOMAIN-MIRRORING: an empty path replaced the whole row in Rust), all fixed; out of scope 2 (AGENTS §Git: items 3, 5, and 6 had no `Escapes:` line, added; CACHE-REFRESH: a delete does not refresh the deck list for a deck still being created, in `tasks/DEFERRED.md`)
Change rounds: 2

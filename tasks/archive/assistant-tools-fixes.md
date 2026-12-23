# Assistant tools and settings changes fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md, docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-TOOL-ACTIVITY.md, docs/specs/ENTRIES.md, docs/specs/INTERFACE-SETTINGS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/MOBILE-HOST.md, apps/mobile/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/I18N.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about the assistant's tools and its settings changes from the audit round of 15-21 Dec 2026.

- The eleven findings (ADATA, AGEN, ACHG, LSET-3) come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 5.
  The ADATA and AGEN findings were audited at `2893c2ba`, the ACHG findings at `8dadddea`, and LSET-3 at `5137e7bb`.
- Triage read the cited code again at `282fe0e0`, where this task branches; all eleven still hold.
  No test has reproduced any of them.
- FOUND-1 was found during that triage, beside AGEN-2.
- Line numbers below are at `282fe0e0`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- Undo never makes a deleted preset or template the default: it shows an error and stays;
- the assistant knows how many cards a deck holds with its subdecks, and that a deck's card list leaves them out;
- a proposed card that no layout shows is sent back to the model, not shown in a table that cannot add it;
- the tool rows count entries as entries;
- a deleted entry's last tags leave the tag suggestions at once, on web and desktop.

## Scope

In: every finding below but LSET-3.
Out:

- the other areas of the audit round;
- a settings write that sync cannot land inside (LSET-3), per question 3;
- the assistant reading or setting tags, which goes to the backlog, per question 2;
- a saved time format outside the presets (ISET-2), which belongs to the settings area of the round.

### Should-fix

- ADATA-1. Spec violation, Should-fix: deck counts and deck cards silently exclude subdecks.
  Decision: fixed by item 2, per question 1.
  - `list_decks` and `get_deck` report `counts[deck.id]`
    (`libs/ai/src/lib/assistant-tool-executor.ts:133-134`, `:164-165`), and both hosts count each deck's own cards
    (`getCardCounts` in `libs/db-sqlite/src/lib/cards.ts`, `get_card_counts` in `crates/koloda/src/repo/cards.rs`).
  - `get_deck_cards` reads the deck's own cards only (`assistant-tool-executor.ts:181`).
  - Neither ASSISTANT-DATA-ACCESS.md (§Resources, §Tools) nor the three tool descriptions
    (`libs/ai/src/lib/assistant-tools.ts:406`, `:424`, `:440`) say so, while the lesson and statistics tools say
    "with its subdecks".
  - A parent deck whose cards all sit in subdecks reads as empty, and a duplicate check on it misses them.
- AGEN-1. Spec violation, Should-fix: a proposed entry that no layout shows reaches the table, and Add refuses it.
  Decision: fixed by item 3.
  - `shapeProposedCardFields` (`libs/ai/src/lib/assistant-tools.ts:1109`) rejects only an all-empty card and an empty
    required field. `AssistantToolTemplate` (`:161`) has no layouts to check, though every host returns them.
  - Add refuses content that no layout shows (`libs/srs/src/lib/entries.ts`, `crates/koloda/src/domain/entries.rs`), and
    the row ends in a final `error`.
  - ENTRIES.md §Cards of an Entry rejects such content; ASSISTANT-CARD-GENERATION.md §How Cards Are Proposed does not
    name it as invalid.
  - It takes a template whose displayed fields are all optional.
- ACHG-1. Spec violation, Should-fix: Undo restores a default preset or template that was deleted since.
  Decision: fixed by item 1.
  - ASSISTANT-SETTINGS-CHANGES.md §Undo: "restoring a default preset fails when that preset was deleted since."
  - The change checks that both exist (`assistant-tool-executor.ts:261-268`), since the host save checks only the id's
    shape. Undo has no such check (`libs/assistant-react/src/lib/ui/use-undo-settings-change.ts`).
  - Ordinary use reaches it: the assistant makes preset B the default, the user deletes preset A, and Undo makes A the
    default again. The phone uses the same hook.

### Later

- LSET-3. Risk, Later: the assistant's change and its undo write the whole learning row from an earlier read.
  Decision: skipped, deferred by the human (question 3).
  - Both read the row, then save it whole (`assistant-tool-executor.ts:247-275`, `saveSettingsRows` in
    `libs/ai/src/lib/settings-changes.ts`, `use-undo-settings-change.ts`). A sync apply that lands in between is
    overwritten, and the old value is then sent to the other devices as a local change.
  - The window is milliseconds.
  - The audit's fix does not work: it sends the changed fields as a merge patch, but in a patch `null` deletes the key,
    and the schema then fills in its default (`patch_settings` in `crates/koloda/src/repo/settings.rs`, `patchSettings`
    in `libs/db-sqlite/src/lib/settings.ts`). `null` is how a daily limit says "no limit", so setting Total to no limit
    would save 200.
- ADATA-2. Product decision, Later: the assistant neither reads nor sets tags, and nothing keeps that decision open.
  Decision: fixed by item 7, per question 2.
  - `tasks/archive/card-tags.md`, question 5, left it for later, with no backlog or deferred entry.
  - §Resources does not say that tags are unread, so a question about a tag gets a guess.
- ADATA-3. Improvement, Later: the `get_deck_cards` row says "N cards" for N entries.
  Decision: fixed by item 4.
  - The output's `cards` array has held one item per entry since `03d35f5e`, and the row counts it under the cards label
    (`libs/ai-react/src/lib/ai-tool-activity-text.ts:103`). On a deck with two layouts, "10 cards" stands for 20.
  - ASSISTANT-TOOL-ACTIVITY.md §Summaries says "how many cards came back".
- AGEN-3. Improvement, Later: the `propose_cards` row counts entries as cards.
  Decision: fixed by item 4.
  - Same file, line 108. On a two-layout template, "5 cards" adds 10.
- ADATA-4. Improvement, Later: a doc comment says that sync status comes only on the desktop.
  Decision: fixed by item 2.
  - `assistant-tool-executor.ts:70`; the phone returns it too (`apps/mobile/src/host/ai-runtime.ts`).
- AGEN-2. Risk, Later: writes of an entry name the `cards` kind.
  Decision: fixed by item 5.
  - `libs/assistant-react/src/lib/ui/use-proposed-cards.ts:22`, `apps/mobile/src/components/add-card.tsx:38`, and
    `apps/mobile/src/components/edit-card.tsx:25`. The web and desktop dialogs name `entries`.
  - CACHE-REFRESH.md (§Ruling): a write names the kinds it changes. Nothing shows it today, since these writes carry no
    tags.
- FOUND-1. Risk, Later: deleting an entry or a deck leaves its tags in the suggestions.
  Decision: fixed by item 5.
  - Entry deletes name `["cards", "reviews"]` and deck deletes `["decks", "cards", "reviews"]`:
    `libs/srs-react/src/lib/cards/delete-card.tsx:18`, `cards-table-cell-delete-card.tsx:19`,
    `cards-table-selection-controls.tsx:31`, `libs/srs-react/src/lib/decks/delete-deck.tsx:20`, and on the phone
    `card-view.tsx:28`, `deck-cards.tsx:31`, `deck-details.tsx:56`.
  - Only the `entries` row of `DATA_KIND_QUERY_KEYS` refreshes the tag library
    (`libs/core-react/src/lib/cache-refresh.ts`).
  - ENTRIES.md §Tags: a tag no entry carries any more leaves the library. The suggestions keep it for up to a minute.
    The phone shows no tags.
- ACHG-2. Spec violation, Later: the tool description does not name the Default value of the date and time formats.
  Decision: fixed by item 6.
  - `assistant-tools.ts:499` names only date-fns patterns. Default is stored as `"locale"`
    (`libs/app/src/lib/settings-interface.ts`), so "put my time format back to default" gives the model nothing to send.
  - §What the Model Is Told: "each setting it may change and the values it takes".
- ACHG-3. Improvement, Later: the phone copies the shell's saved-settings hook line for line.
  Decision: fixed by item 8.
  - `useSavedSettingsShown` in `apps/mobile/src/components/assistant-hosts.tsx` repeats
    `libs/app-react/src/lib/hooks/use-assistant-settings-changes.ts`, its WHY included.

## Open questions

- [x] 1. ADATA-1: only say that deck counts leave out subdecks, or report subtree totals too? — Both.
- [x] 2. ADATA-2: put "the assistant reads and sets tags" on the backlog, or drop it? — On the backlog.
- [x] 3. LSET-3: skip it and record it in `tasks/DEFERRED.md`? — Yes. The window is milliseconds, and a safe fix needs a
  new settings write that can set `null`, on all three hosts. The settings form has the same shape by an accepted choice.

## Plan

- [x] 1. Refuse an Undo that restores a deleted default (ACHG-1)
  Goal: one function in `libs/ai/src/lib/settings-changes.ts` checks that the default preset and template in a list of
  values exist. The `change_settings` executor and `undoSettingsChange` both call it before they save.
  - Undo reads the presets and templates fresh, and only when the change touched that default.
  - On a missing one nothing is saved, the row shows the error, and Undo stays, as §Undo says.
  - Tests in `settings-change-undo.test.tsx`: a deleted preset and a deleted template each refuse the Undo, and
    neither the learning nor the interface row is saved. The executor's own tests keep passing.
  Constraints: the executor's error texts do not change. No host save changes.
  Done when: the new tests fail on the old code and pass; `bun run check:changed` passes.
  Commit: Refuse an Undo that restores a deleted default
  Depends on: none

- [x] 2. Tell the assistant what a deck's subdecks hold (ADATA-1, ADATA-4)
  Goal: `list_decks` and `get_deck` keep a deck's own card and entry counts. A deck with decks below it also carries both
  counts for itself with all of them.
  - The executor sums them from the decks and counts it already reads.
  - The three descriptions say that the counts and the listed cards are the deck's own, and that a check for duplicates
    under a parent deck reads each deck below it.
  - §Resources and §Tools of ASSISTANT-DATA-ACCESS.md say the same. Run `bun run gen:help`.
  - The comment on `getAppInfo` names the desktop and the phone.
  - Tests in `assistant-tool-executor.test.ts`: a parent with no cards of its own reports its subdecks' totals through
    two levels, and a deck with none below it carries no second pair.
  Constraints: `get_deck_cards` still lists one deck, since subdecks may use other templates. No host query changes, and
  `libs/ai` does not import `@koloda/srs`.
  Done when: the new tests and `bun run check:changed` pass.
  Commit: Tell the assistant what a deck's subdecks hold
  Depends on: none

- [x] 3. Reject a proposed card that no layout shows (AGEN-1)
  Goal: `AssistantToolTemplate` carries the layouts, and `propose_cards` drops a card none of them shows, counted in
  `rejectedCount`. The message names the displayed fields, so the model can fill one in the same turn.
  - §How Cards Are Proposed in ASSISTANT-CARD-GENERATION.md lists the case as invalid. Run `bun run gen:help`.
  - Tests in `libs/ai`: a card with text only in a revealed field is dropped with the message, and a card that one of
    two layouts shows is accepted.
  Constraints: the rule is the one in ENTRIES.md §Cards of an Entry. The tool output does not gain the layouts.
  Done when: the new tests fail on the old code and pass; `bun run check:changed` passes.
  Commit: Reject a proposed card that no layout shows
  Depends on: none

- [x] 4. Count entries as entries in the tool rows (ADATA-3, AGEN-3)
  Goal: the `get_deck_cards` and `propose_cards` rows say "10 entries", in Russian "10 записей", the word the card
  screens use. ASSISTANT-TOOL-ACTIVITY.md §Summaries says the same. Run `bun run gen:help`.
  Constraints: the catalogs are extracted and compiled for all three apps; the cards label goes if nothing uses it.
  Done when: the updated tests in `ai-tool-activity.test.tsx`, `bun run check:i18n`, and `bun run check:changed` pass.
  Commit: Count entries as entries in the tool rows
  Depends on: none

- [x] 5. Refresh the tags when entries are added, edited, or deleted (AGEN-2, FOUND-1)
  Goal: every write of an entry names `entries`: the three in AGEN-2, and the seven deletes in FOUND-1 in place of
  `cards`.
  - One test each for deleting a card and a deck on web: the tag library is refreshed.
  Constraints: the refresh table does not change. Progress resets keep `cards`.
  Done when: the new tests fail on the old code and pass; `bun run check:changed` passes.
  Commit: Refresh the tags when entries are deleted
  Depends on: none

- [x] 6. Tell the assistant how to restore the default date format (ACHG-2)
  Goal: the `change_settings` description says that `locale` is the Default of the date and time formats, which follows
  the interface language.
  Constraints: that line of the description only.
  Done when: `bun run check:changed` passes.
  Commit: Tell the assistant how to restore the default date format
  Depends on: none

- [x] 7. Say that the assistant does not read tags (ADATA-2)
  Goal: §Resources of ASSISTANT-DATA-ACCESS.md and the `get_deck_cards` description say that tags are not read or set.
  Run `bun run gen:help`.
  - `tasks/BACKLOG.md` gains `assistant-tags` at the bottom, with no brief: let the assistant read and set entry tags,
    and read today's lessons by tag.
  Constraints: no tool gains a tag.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Say that the assistant does not read tags
  Depends on: 2

- [x] 8. Share the hook that shows a saved settings change (ACHG-3)
  Goal: `libs/assistant-react` exports one hook from its main and its DOM-free entry. It registers the function it is
  given as the settings change handler, with the current store and query client. The shell and the phone both pass it
  `showSavedSettings`, and their own copies are gone.
  - The rows of `agents/ASSISTANT-MAP.md` and `libs/app-react/README.md` that name the old hook point at the new one.
  Constraints: `libs/assistant-react` does not import `@koloda/settings-react` (ASSISTANT-MAP.md §Do not reintroduce).
  Behavior does not change.
  Done when: `bun run check:workspace-deps` and `bun run check:changed` pass.
  Commit: Share the hook that shows a saved settings change
  Depends on: none

Item 1 fixes a bug that `234731c3` brought, and item 3 one that `52da9e28` brought.
Item 2's is `0d334362`, item 4's `03d35f5e`, item 5's `1e2e5358`, and item 6's `aaf53e52`.
Their commits carry `Escapes:`.

## Outcome

Eleven of the twelve findings are fixed; LSET-3 is in `tasks/DEFERRED.md`.

- Undo refuses to restore a default preset or template that was deleted since, and saves nothing.
- A deck with decks below it also reports both counts for itself with all of them, and the tool descriptions tell the
  assistant to read each deck below when it checks for duplicates.
- `propose_cards` drops a card that no layout shows, and its message names the fields the layouts display.
- The tool rows count entries, in English and Russian.
- Adding, editing, and deleting entries, and deleting a deck, refresh the tags on every host.
- The assistant is told that `locale` restores the default date and time formats, and that it cannot read or set tags.
  `assistant-tags` is in `tasks/BACKLOG.md`.
- The shell and the phone share `useSettingsChangeHandler` from `@koloda/assistant-react`.

Checks: the steps of `bun run check:changed` passed on the tip before Archive.
The new tests for items 1, 3, and 5 failed on the old code; those of items 2 and 4 were not run against it.
Item 5's tests cover a bulk delete in the cards table and a deck delete on web and desktop; the phone has none.
`use-assistant-session.test.tsx` failed once in item 8 because of the order the test files ran in, and passed on a rerun.
No app, e2e suite, or phone ran; those checks and the flaky test are handoffs in `tasks/DEFERRED.md`.
The agent's self-review found nothing to fix; no independent review ran.

Spec: docs/specs/ASSISTANT-CARD-GENERATION.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-TOOL-ACTIVITY.md
Review: not run
Change rounds: 0

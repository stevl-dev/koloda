# Assistant chat fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/ASSISTANT-AI-PROFILE-STATE.md, docs/specs/ASSISTANT-TOOL-ACTIVITY.md, docs/specs/ASSISTANT-SETTINGS.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/STORAGE-BUCKETS.md, agents/DECISIONS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/CSS.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about the assistant's chat, conversations, and AI profile state from the audit round of
15-21 Dec 2026.

- The fifteen findings (ALIST, AMSG, APROF, AIM, ACONV, ATOOL, ASET) come from
  `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 2.
  They were audited at `8dadddea`, and AIM-1 at `5137e7bb`.
- Triage read the cited code again at `16c1038c`, where this task branches; all fifteen still hold.
  No test has reproduced any of them.
- Line numbers below are at `16c1038c`.
- Paths under `libs/assistant-react` are relative to `src/lib/` where a line says so.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- the phone asks before it deletes any conversation that had a run, loaded or not;
- the phone offers no Retry that would send files the selected model does not accept;
- a submit the engine refuses leaves a reverted conversation's hidden turns in place;
- a new conversation starts with parameters chosen for its own model;
- the phone's temperature field shows the value Save writes;
- the assistant specs and the help built from them match what the apps do.

## Scope

In: every finding below.
Out:

- the other areas of the audit round, including the assistant's tools and settings changes (ADATA, AGEN, ACHG), the AI
  providers (AIP, AIM-2), and the phone's hotkey help (HK-6);
- foreground tokens used as backgrounds in `assistant-conversations-list.tsx`, which the report lists as a loose end
  and does not judge;
- the unrun phone checks of the assistant (`tasks/DEFERRED.md`, `apps/mobile`), a known handoff.

### Must-fix and Should-fix

- ALIST-1. Spec violation, Must-fix: on the phone, Delete skips its confirmation for a conversation that is not loaded,
  including a blocked one.
  Decision: fixed by item 1.
  - `apps/mobile/src/app/conversation/[id]/index.tsx:23` computes `hasTurns` from `assistantRunsAtom`. That atom reads
    the empty initial state when the conversation is not in the store (`state/conversation-store.ts`,
    `assistantConversationStateAtom`).
  - A blocked restore never enters the store, and a conversation still restoring is not there yet.
    `DeleteConversation` then deletes at once (`apps/mobile/src/components/delete-conversation.tsx:23-27`).
  - The route already holds the saved row, `listed` (`:22`), and does not use its `hasTurns`.
    The web sidebar picks between the two by `loadedConversationIdsAtom`
    (`libs/assistant-react`, `ui/assistant-conversations-list.tsx:49`), which `@koloda/assistant-react/engine` exports.
  - ASSISTANT-CONVERSATION-LIST.md §Delete: "Delete still asks for confirmation after a run has been submitted."
  - The phone's test "deletes it from the header and goes back to the list" (`assistant-chat.test.tsx:326`) seeds a
    blocked row without `hasTurns`, which lists as a draft, so it does not show the bug.
  - Introduced by `9c6b419a`.
- AMSG-1. Spec violation, Should-fix: the phone offers Retry while the conversation's files block submit.
  Decision: fixed by item 2.
  - ASSISTANT-MESSAGES.md §Retrying a Run: "Retry is not offered while submit is blocked by files the selected model
    does not accept."
  - Web gates it with `isRetryBlocked` (`libs/assistant-react`, `ui/assistant-chat.tsx:218`). The phone computes the
    same `blockedReasons` (`apps/mobile/src/components/assistant-chat.tsx:104`) and uses it for submit only; Retry is
    `item.id === tailMessageId && !isProcessing` (`:209`).
  - `handleRetry` has no file check of its own (`runs/use-run-orchestration.ts:57-100`), so a failed turn whose history
    holds an image is sent to a model that takes none.
  - Introduced by `e05f27b9`.
- APROF-1. Spec violation, Should-fix: a run start moves the global record to the run's model but keeps another
  model's parameters.
  Decision: fixed by item 4.
  - `lastUsedOnRunStart` (`state/ai-profile-sync.ts:11-17`) returns the profile and model only, and
    `useSetGlobalAIProfileState` (`use-global-ai-profile-state.ts:11-31`) keeps the stored parameters.
    Submit and Retry both call it (`runs/use-run-orchestration.ts:90`, `:161`).
  - Scenario: conversation A runs model X at `high`. In conversation B the user picks model Y at `low`.
    Back in A, a submit records X with `low`, and the next new conversation starts on X at `low`, which the user never
    chose for X.
  - ASSISTANT-AI-PROFILE-STATE.md §Relationships: "a model change resets the parameters to that model's defaults".
    §Global AI Profile State does not say which values a run start writes.
  - `use-global-ai-profile-state.test.ts:14` pins the wrong behavior.
    The WHY comment in `ai-profile-sync.ts` gives its reason: a run start must not clear what the picker wrote.
    The conversation's own parameters already hold what the picker wrote there, so writing them whole keeps that.
  - Introduced by `61b35d71`.
- AIM-1. Spec violation, Should-fix: ASSISTANT-MESSAGES.md gives the assistant the card image formats and size, which
  the assistant does not take.
  Decision: fixed by item 9.
  - §Attaching Files (`:125`) points at MEDIA.md §Formats and Size, which since `be1eac28` and `7b2f9759` lists SVG and
    a 100 MB image on desktop.
  - The assistant takes PNG, JPEG, GIF, WebP, and AVIF up to 5 MB on every host (`ATTACHMENT_MIMES` and
    `ATTACHMENT_MAX_BYTES`, `libs/srs/src/lib/attachments.ts:5-7`). `card-images-in-files` chose that (its question 8).
  - The line is in both help corpora, so the assistant can tell a user that an SVG or a 100 MB image attaches.

### Later

- ACONV-1. Risk, Later: a submit after revert can delete the hidden turns when the engine rejects the command
  synchronously.
  Decision: fixed by item 3.
  - `handleGenerate` dispatches `commitRevert` (`runs/use-run-orchestration.ts:153`) before `dispatchCommand` (`:165`),
    which throws at once for a duplicate run or a closed engine
    (`libs/assistant/src/lib/conversation-runtime.ts`, `startExclusive`).
    The catch then neither starts a run nor brings the hidden turns back.
  - The guard at `:121` knows only runs this hook instance started. A run started before the chat remounted, then
    canceled by revert, stays occupied in the engine until its abort settles; a submit in that gap hits the throw.
  - ASSISTANT-MESSAGES.md §Reverting the Conversation: hidden messages are deleted only when a new prompt is submitted.
  - Introduced by `a372676b`, which moved acceptance before `submitTurn` but not before `commitRevert`.
- ALIST-2. Spec violation, Later: §Creating a Conversation leaves out that attaching a file assigns the identity.
  Decision: fixed by item 9.
  - ASSISTANT-CONVERSATION-LIST.md `:43` names only the prompt's first change. A first attached file mints an identity
    too (`state/conversation-actions.ts`), which only ASSISTANT-MESSAGES.md `:150` says.
- AMSG-2. Spec violation, Later: §Message Content describes "metadata lines" that nothing renders, and restates user
  message display.
  Decision: fixed by item 9.
  - ASSISTANT-MESSAGES.md `:289` "Other non-text content is shown as metadata lines."; `MessagePart` returns null for
    every part that is not text (`libs/ai-react/src/lib/ai-chat-message.tsx`).
  - `:271` "User messages are displayed as paragraphs." restates `:48`.
- AMSG-3. Spec violation, Later: a Statistics link shows as text on the phone, but the specs and the phone's help name
  only Hotkeys.
  Decision: fixed by item 9.
  - `apps/mobile/src/components/app-links.ts` maps `statistics` and `settings/hotkeys` to null.
    ASSISTANT-CONVERSATIONS.md §Mobile App (`:282`) and `docs/help/mobile/APP-MAP.md` §Navigation name Hotkeys only.
- AMSG-4. Risk, Later: the phone renders every mounted turn again on each keystroke and each streamed chunk.
  Decision: fixed by item 8, per question 1.
  - `renderItem` is a new closure on every `AssistantChat` render (`apps/mobile/src/components/assistant-chat.tsx:202`),
    the prompt atom is read in the same component (`:78`), and `ChatMessage` (`:299`) is not memoized.
    The React Compiler is not set up in `apps/mobile`.
  - The callbacks change each time too: `revert` closes over `promptInput` (`:148`), `resolveAppLink` and `onRetry` are
    made in render, and the route passes inline handlers.
  - Web memoizes its turn for this reason (`ui/use-assistant-message-renderer.tsx:237-248`).
  - FlatList's window bounds the cost, and no device profile has measured it.
- ATOOL-1. Spec violation, Later: a `change_settings` output is never shortened, which §Long Inputs and Outputs does
  not allow.
  Decision: fixed by item 9, in the spec.
  - ASSISTANT-TOOL-ACTIVITY.md `:67` has no exception. `state/conversation-run-tools.ts` keeps that output whole, since
    Undo reads the old values from it; its size is bounded by the settings the tool can change.
- ATOOL-2. Risk, Later: a shortened `get_lessons_today` or `get_statistics` output would lose its deck title.
  Decision: fixed by item 6.
  - Both nest the title as `deck: { deckId, title }` (`libs/ai/src/lib/assistant-tools.ts:789`, `:828`).
    `boundToolOutput` keeps a top-level `title` only (`state/conversation-run-tools.ts`), and the row's summary reads
    `output.deck.title` (`libs/ai-react/src/lib/ai-tool-activity-text.ts`).
  - A one-deck output is about 700 characters plus the title today, under the 2,000 limit, so no user sees this yet.
- ATOOL-3. Improvement, Later: `toolActivityHeadline` keeps an `isError` variant nobody passes.
  Decision: fixed by item 10, per question 2.
  - `libs/ai-react/src/lib/ai-tool-activity.tsx:29-35`; both calls (`:145`, `:186`) pass nothing.
    A failed row shows an error icon and "Failed" instead.
- ACONV-2. Improvement, Later: conversation files are still described as images after text files and PDFs shipped.
  Decision: fixed by item 11.
  - Conversation files called images: `docs/decisions/STORAGE-BUCKETS.md:21`, `crates/koloda/README.md:29`,
    `crates/koloda/src/repo/conversation_attachments.rs:1`, `apps/electron/IPC.md:127`,
    `crates/koloda-host/src/commands.rs:43`, `libs/app-react/src/lib/hooks/use-attachment-sweep.ts:6` and `:21`.
  - Card files, which can be audio or video, called images: the same `use-attachment-sweep.ts:6`,
    `libs/app-react/README.md:17`, `libs/core-react/README.md:29` (`fetchedAttachmentsAtom`).
  - `V19__conversation_attachments.sql` says it too, but a shipped migration is not edited.
- ASET-1. Risk, Later: the phone's temperature field shows the typed text, not the value it saves.
  Decision: fixed by item 7.
  - `TemperatureInput` (`apps/mobile/src/components/settings-assistant.tsx:182-201`) keeps its own `text`.
    Typing `0.25` stores `0.3` and still shows `0.25`; typing `abc` keeps the last number and shows `abc`.
  - The phone's other number fields always show their value (`apps/mobile/src/components/number-input.tsx`).
    This one needs its own text while the user types, since `0.` is no number yet.
  - Introduced by `a916218e`.
- APROF-2. Improvement, Later: the "newest profile" rule has two homes.
  Decision: fixed by item 5.
  - `pickDefaultProfile` (`state/ai-profile-state.ts:95-100`) and `useAIProfiles`'s `defaultProfileId`
    (`libs/ai-react/src/lib/use-ai-profiles.ts:30-36`) sort by `createdAt` the same way.
    `use-assistant-profile-selection.ts` uses the second for a conversation (`:82`) and the first for the global
    record (`:94`).

### Resolved deferred entries

None. The report listed none for this area.

## Open questions

- [x] 1. AMSG-4: memoize the phone's turns now, though no device profile shows a slowdown? — Yes. Web already does it,
  the change is small, and a test can count renders without a device.
- [x] 2. ATOOL-3: drop the unused red headline, or use it on failed tool rows? — Drop it, since a failed row already
  shows an error icon and "Failed".

## Plan

- [x] 1. Ask before deleting an unloaded conversation on the phone (ALIST-1)
  Goal: in `apps/mobile/src/app/conversation/[id]/index.tsx`, `hasTurns` comes from the live runs only when
  `loadedConversationIdsAtom` holds the conversation, else from the saved row (`listed?.hasTurns`), and is true when
  neither is known, so Delete asks.
  - Tests in `assistant-chat.test.tsx`: a blocked conversation whose row has turns asks, and Cancel keeps it.
    The existing blocked case, whose row is a draft, still deletes at once.
  Constraints: `DeleteConversation` and the web app do not change.
  Done when: the new test fails on the old code and passes; the mobile tests and `bun run check:changed` pass.
  Commit: Ask before deleting an unloaded conversation on the phone
  Depends on: none

- [x] 2. Hide Retry on the phone while files block submit (AMSG-1)
  Goal: the phone's `canRetry` (`apps/mobile/src/components/assistant-chat.tsx`) is also false while `blockedReasons`
  is not empty.
  - Test beside the phone's other file cases (`assistant-attachments.test.tsx`), mirroring web's in
    `use-assistant-message-renderer.test.tsx`: a failed turn with an image offers Retry with a model that takes images,
    and none with one that does not.
  Constraints: no check inside `handleRetry`; both shells gate the button.
  Done when: the new test fails on the old code and passes; the mobile tests and `bun run check:changed` pass.
  Commit: Hide Retry on the phone while files block submit
  Depends on: none

- [x] 3. Commit a revert only once the engine accepts the run (ACONV-1)
  Goal: in `handleGenerate` (`libs/assistant-react`, `runs/use-run-orchestration.ts`), dispatch `commitRevert` after
  `dispatchCommand` returned and before `submitTurn`, in the same tick.
  The run's body starts one microtask after acceptance, so no event of the run can arrive in between.
  - Update the INVARIANT and WHY comments that say every early return precedes `commitRevert`.
  - Test: a submit in a reverted state whose `dispatchCommand` throws `AssistantDuplicateRunError`, and one that throws
    `AssistantEngineClosedError`, keep the hidden messages, their runs, and the revert state.
  Constraints: keep the order "accept, then `submitTurn`" (`agents/ASSISTANT-MAP.md` §Do not reintroduce).
  Done when: the new cases fail on the old code and pass; the `assistant-react` tests and `bun run check:changed` pass.
  Commit: Commit a revert only once the engine accepts the run
  Depends on: none

- [x] 4. Record a run's own model parameters as last used (APROF-1)
  Goal: a run start replaces the global record with the run's profile, model, and the conversation's stored
  parameters, instead of keeping the parameters the record had.
  - Take the parameters from the conversation's state, not from the resolved reasoning effort in the run config: that
    one is the model's default when the user chose none, and would be recorded as a choice.
  - `lastUsedOnRunStart` returns a whole `AIProfileState`, which the session writes to `aiProfileStateAtom`, as a
    profile or model change does. `useRememberLastUsedAIProfile` and its test go away. Rewrite the WHY comment.
  - ASSISTANT-AI-PROFILE-STATE.md §Global AI Profile State: cases 1 and 3 say that a run start writes the run's
    profile, model, and parameters. Run `bun run gen:help`.
  - Tests in `use-run-orchestration.test.ts`: a submit records the conversation's parameters, and none left from another
    model; a retry passes them too.
  Constraints: the picker's own writes to the record do not change.
  Done when: the scenario in APROF-1 ends with X at `high`; the `assistant-react` tests and `bun run check:changed`
  pass.
  Commit: Record a run's own model parameters as last used
  Depends on: 3

- [x] 5. Choose the default AI profile in one place (APROF-2)
  Goal: `reconcileAIProfileState` takes the default profile id that `useAIProfiles` computed, and `pickDefaultProfile`
  goes away.
  Constraints: no behavior change.
  Done when: the `assistant-react` and `ai-react` tests and `bun run check:changed` pass.
  Commit: Choose the default AI profile in one place
  Depends on: 4

- [x] 6. Keep the deck title of a shortened figures row (ATOOL-2)
  Goal: `boundToolOutput` (`libs/assistant-react`, `state/conversation-run-tools.ts`) keeps `deck.title` as `title`
  when the output has a `deck` object and no `title` of its own. The summary for `get_lessons_today` and
  `get_statistics` (`libs/ai-react/src/lib/ai-tool-activity-text.ts`) falls back to that `title`.
  - Tests: a bounded output with a `deck` in `conversation-reducer-runs.test.ts`, beside the `get_deck` case, and its
    summary in `ai-tool-activity.test.tsx`.
  Constraints: outputs under the limit are stored as before.
  Done when: the new tests, the `assistant-react` and `ai-react` tests, and `bun run check:changed` pass.
  Commit: Keep the deck title of a shortened figures row
  Depends on: none

- [x] 7. Show the temperature the phone will save (ASET-1)
  Goal: `TemperatureInput` shows the typed text only while the user edits it. On blur, and once Save succeeds, it shows
  the field's value: `0.25` becomes `0.3`, and `abc` the last number.
  Save does not blur the field, since the screen's ScrollView keeps the keyboard on taps.
  - Tests in `settings-assistant.test.tsx` for both cases.
  Constraints: a value outside 0-2 is still kept and rejected on Save, as ASSISTANT-SETTINGS.md §Mobile App says.
  Done when: the new tests fail on the old code and pass; the mobile tests and `bun run check:changed` pass.
  Commit: Show the temperature the phone will save
  Depends on: none

- [x] 8. Render only the turns that changed on the phone (AMSG-4, per question 1)
  Goal: in `apps/mobile/src/components/assistant-chat.tsx`, `ChatMessage` is wrapped in `memo`, and every prop it takes
  keeps its identity while its turn does not change.
  - `revert` reads the prompt when it runs instead of closing over it; `renderItem`, `resolveAppLink`, and the retry
    callback are stable; the route passes stable handlers.
  - A `// WHY:` comment on the memo, as web's `AssistantTurn` has.
  - Test: typing in the prompt, and a chunk streamed into the last turn, do not render a finished reply again.
  Constraints: no change to what the chat shows. Keep the Retry rule of item 2.
  Done when: the new test fails on the old code and passes; the mobile tests and `bun run check:changed` pass.
  Found on the way: `useAssistantSession` gave `retry` and `revert` a new identity on every render, so web's memoized
  turns never skipped a render in the app either. Fixed first, for both, in its own commit:
  "Keep the assistant session's callbacks stable" (Escapes: 6e425782).
  Commit: Render only the turns that changed on the phone
  Depends on: 2

- [x] 9. Bring the assistant specs up to date with the apps (AIM-1, ALIST-2, AMSG-2, AMSG-3, ATOOL-1)
  Goal:
  - ASSISTANT-MESSAGES.md §Attaching Files names the assistant's own image formats (PNG, JPEG, GIF, WebP, AVIF) and
    their 5 MB limit instead of pointing at card images.
  - ASSISTANT-CONVERSATION-LIST.md §Creating a Conversation says that a first attached file assigns the identity too,
    and ASSISTANT-MESSAGES.md §Attaching Files points there.
  - ASSISTANT-MESSAGES.md §Message Content loses "User messages are displayed as paragraphs." and "Other non-text
    content is shown as metadata lines."
  - ASSISTANT-CONVERSATIONS.md §Mobile App and `docs/help/mobile/APP-MAP.md` §Navigation name Statistics beside
    Hotkeys as screens the phone lacks, so links to them show as text.
  - ASSISTANT-TOOL-ACTIVITY.md §Long Inputs and Outputs says that a settings change keeps its whole output, since Undo
    needs it, and points at ASSISTANT-SETTINGS-CHANGES.md §Undo.
  - Run `bun run gen:help`.
  Constraints: docs and the generated help only.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Bring the assistant specs up to date with the apps
  Depends on: 4

- [x] 10. Drop the unused error style of tool rows (ATOOL-3, per question 2)
  Goal: `toolActivityHeadline` (`libs/ai-react/src/lib/ai-tool-activity.tsx`) becomes a plain class string.
  Constraints: no visual change.
  Done when: the `ai-react` tests and `bun run check:changed` pass.
  Commit: Drop the unused error style of tool rows
  Depends on: none

- [x] 11. Call conversation and card files files (ACONV-2)
  Goal: each line ACONV-2 cites says files where it says images; `fetchedAttachmentsAtom` is described as the card
  media the engine downloaded.
  Constraints: comments, docs, and one log message only. Leave `V19__conversation_attachments.sql` alone.
  In `STORAGE-BUCKETS.md`, only the table's label changes, not the ruling.
  Done when: `bun run check:docs` and `bun run check:changed` pass.
  Commit: Call conversation and card files files
  Depends on: none

## Outcome

All fifteen findings are settled, and one more defect found on the way is fixed.

- The phone asks before deleting a conversation it has not loaded, or cannot open, unless its row says no run was
  submitted.
- Retry on the phone hides while the model does not take the conversation's files, as on web.
- A revert is committed only once the engine accepts the new run, so a refused submit no longer deletes the hidden
  messages.
- A run records its conversation's own model parameters as last used, and none left from another model.
- The default AI profile is chosen in one place.
- A shortened "Lessons today" or "Statistics" row keeps its deck's title.
- The phone's temperature field shows the rounded value once the user leaves it or saves.
- The phone renders only the turns that changed.
- `useAssistantSession` keeps `retry` and `revert` stable.
  They changed on every render, so web's memoized turns had never skipped one in the app.
- The specs, the phone's app map, and the wording for conversation and card files match the code; the unused error style
  of tool rows is gone.
- Known limit, not deferred: a memoized turn's "Today" label stays past midnight until that turn renders again.
- Android's Back hides the keyboard without leaving the temperature field, so the typed text stays until the field loses
  focus or is saved.

Checks: the new tests for items 1, 2, 3, 7, and 8, item 6's reducer test, and the session test failed on the old code;
item 4's tests and item 6's row label case were not run against it.
`bun run check:changed` passed on the tip before Archive.
On the Android emulator, with a debug build and a mock provider, Delete on a conversation that cannot be opened, Retry
with an image, and the temperature field behaved as specified.
In a debug build, the first Send after the file picker reloads the app: the picker drops Metro's connection, and Expo
reloads when a lazy import then runs.
The agent's self-review found nothing to change; no independent review ran.
The web checks and typing in a long chat on a real phone are handoffs in `tasks/DEFERRED.md`.

Spec: docs/specs/ASSISTANT-AI-PROFILE-STATE.md, docs/specs/ASSISTANT-CONVERSATION-LIST.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/ASSISTANT-SETTINGS.md, docs/specs/ASSISTANT-TOOL-ACTIVITY.md
Review: not run
Change rounds: 0

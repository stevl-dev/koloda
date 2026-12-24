# Unsaved data fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/SYNC.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/MOBILE-HOST.md, libs/assistant/README.md, libs/assistant-react/README.md, libs/native-host/README.md, apps/mobile/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Stop the apps from losing what the user did when the network drops, a web link is clicked, or a save fails.

- LESS-1 comes from the audit report `tmp/audits/lesson-screens.md`, and CONV-1 to CONV-4 from
  `tmp/audits/conversation-saves.md`. Both audited `3d155595` on 24 December 2026.
- Triage read the cited code again at `3d155595`, where this task branches; all five hold.
- The audit reproduced each finding with a failing test and tried most of the fixes. No app ran.
  What a real window or phone does is read from code, and the findings say where that matters.
- FOUND-1 was found during triage, beside CONV-1.
- Line numbers below are at `3d155595`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the reports.

Done when:

- with the network off, the desktop and web apps save grades, decks, cards, and settings as they do with it on;
- opening a saved conversation with the network off shows that conversation, and never replaces it;
- after a click on a web link in the desktop app, running answers go on and the next message is sent;
- a message the assistant refuses stays in the prompt box;
- on the phone, a conversation with an emoji at a cut keeps saving;
- a change made while a delete fails, or left over when the phone app went to the background, is saved without another
  change.

## Scope

In: every finding below.
Out:

- the other lesson findings of the same report, including grades dropped when a lesson closes while they are still being
  saved (LESS-7, a product decision), and a lesson left open by Back (LESS-3);
- the other reports of 23 and 24 December 2026 (sync, core, scheduling, assistant tools, phone host);
- the design system's own query client (`apps/design-system/src/app/providers.tsx:13`), which serves sample data in memory;
- the whole-row settings write (`tasks/DEFERRED.md`, `libs/assistant-react`, LSET-3), a known deferred risk.

### Must-fix and Should-fix

- LESS-1. Spec violation, Must-fix: while the computer is offline, the desktop and web apps hold every save in memory, and
  a closed lesson's grades are lost.
  Decision: fixed by item 1.
  - The app's query client sets no `networkMode` (`libs/app-react/src/lib/app-providers.tsx:53-67`), and nothing else in the
    repository does. TanStack Query defaults to `"online"` (`@tanstack/query-core` 5.90.9, `src/retryer.ts:52-56`): after the
    window's `offline` event, each query and mutation waits for `online`, also those that only touch the local database.
  - A lesson saves its results one at a time (`libs/srs-react`, `lesson-uploader.tsx:15-33`), so the later grades wait behind
    the first. Closing the lesson drops them. Quitting drops them too, since the close handshake waits for conversations
    only (`apps/electron-react/src/app/electron-close-coordination.ts`).
  - Every other save waits as well: a deck, a template, a card, settings, proposed cards. A screen whose data is not cached
    stays empty.
  - Starting offline works, because the library assumes a network until an event says otherwise. That hides the problem in a
    quick check.
  - Not affected: conversation saves, which call the host directly, and the phone, whose window has no such event.
  - That an Electron window gets the event was not seen in a running app. The desktop's sync already listens for its
    `online` twin (`apps/electron-react/src/app/use-sync-engine.ts:33`).
  - SYNC.md §What it is: "The app works the same without a network."
  - There since the first query client (`38f3efef`).
- CONV-2. Spec violation, Must-fix: opening a saved conversation after the network dropped replaces it with an empty one.
  Decision: fixed by items 1 and 2.
  - A read held back as in LESS-1 is not loading, has no error, and has no data. `use-conversation-restore.ts`
    (`libs/assistant-react`, `persistence/`) waits only while the read loads (`:75`) and stops on an error, so the held read
    reaches `:92`, where no data counts as no such conversation.
  - The chat then opens a fresh conversation under the same id (`:99`) and marks it as changed (`:122`). Conversation saves
    are not held back, so the empty one replaces the stored one at once.
  - Ordinary use: the connection drops while the chat is open, and the user opens another conversation from the list. Each
    one opened that way is lost, unless it was opened earlier in the session.
  - ASSISTANT-CONVERSATIONS.md §Restore allows no empty conversation in place of a stored one.
  - Introduced by `50a786d5`.
- CONV-3. Spec violation, Must-fix: on the desktop, a click on a web link shuts the assistant down until the app restarts.
  Decision: fixed by items 3 and 4.
  - A click on a link in a reply or on a card starts a navigation, and the page gets `beforeunload`.
    `libs/assistant-react/src/lib/ui/page-unload-shutdown.ts:18` takes that as the app closing and shuts the engine down.
  - The main process then stops the navigation and opens the link in the browser (`apps/electron/src/window.ts:143-145`), so
    the window stays without a working assistant. Running answers end as interrupted, in every conversation.
  - The engine refuses each new message (`libs/assistant/src/lib/assistant-engine.ts`, `assertRunning`).
    `runs/use-run-orchestration.ts:23-26` drops that error, and `libs/ai-react/src/lib/use-ai-chat-input.ts:35` empties the
    prompt box anyway, so the message is gone with no error. Retry does nothing.
  - On the web, `beforeunload` also comes before a `pagehide` that keeps the page for Back, so the rule that keeps the
    engine alive there (`page-unload-shutdown.ts:10-14`) cannot work.
  - ASSISTANT-CONVERSATIONS.md §Interruption: the app stops a run when it closes or crashes.
  - Not seen in a running app. That `beforeunload` runs before the main process hears of the navigation is from Chromium's
    source.
  - Introduced by `623b10b0`: since links stay out of the window, the window outlives the click.
- CONV-1. Spec violation, Should-fix: on the phone, text cut inside an emoji stops a conversation from ever being saved
  again.
  Decision: fixed by item 5; the cuts themselves by item 6, per question 1.
  - An emoji takes two or more UTF-16 units, so a cut at a fixed length can leave half of one. Four texts of a saved
    conversation are cut that way: a tool preview (`libs/assistant-react`, `state/conversation-run-tools.ts:110`), a tool
    error (`:140`), the title (`libs/ai/src/lib/conversations.ts:50`), and a run's error details
    (`libs/assistant/src/lib/assistant-protocol.ts:68`).
  - The phone sends each command to Rust as JSON text (`apps/mobile/src/host/facade.ts:25-27`). `JSON.stringify` writes the
    half as an escape such as `\ud83c`, and Rust's parser refuses the whole command: "unexpected end of hex escape".
  - The half stays in the conversation, so every later save fails too, and so does "Try again". Closing the app loses
    everything since the last good save.
  - With one emoji in each proposed card, 13 of 1,000 generated proposals gave such a save.
  - Not affected: the desktop, where NAPI replaces the half (from reading), and the web, which stores it.
  - ASSISTANT-CONVERSATIONS.md §What Gets Saved: "Everything is saved as-is".
  - Introduced by `7fcd9b77`, which first saved conversations on the phone.

### Later

- CONV-4. Risk, Later: after two kinds of failure, the last change waits for the next one.
  Decision: fixed by items 7 and 8.
  - A delete that fails: changes made while it is under way are skipped
    (`libs/assistant/src/lib/conversation-persistence-host.ts:89`). Rollback saves only what was unsaved before it
    (`create-conversation-save-queue.ts`, `beginDelete`). An answer that ended in that moment counts as saved, so closing the
    app does not save it either. Introduced by `7109f450`.
  - A save that fails while the phone app goes to the background: after three attempts the flush stops all retries
    (`conversation-persistence-host.ts:214`). That is right for a shutdown, but `suspend` uses the same flush
    (`assistant-engine.ts:147`) and the phone's app goes on. "Try again", any change, and the next suspend all save it, so
    only a crash or a kill on screen loses something. Introduced by `7fcd9b77`.
- FOUND-1. Risk, Later: a list row's note preview is cut inside an emoji too, and goes to the AI provider.
  Decision: fixed by item 6, per question 1.
  - `truncateNotes` (`libs/ai/src/lib/assistant-tools.ts:1071`) cuts a deck's or template's note after 150 units, and the
    tool result goes to the model as JSON.
  - Whether a provider refuses the request over half a character, as Rust does, is not confirmed.
  - Found while implementing item 6: `truncate` (`libs/ai/src/lib/error.ts:25`) cuts a provider's error body the same way,
    and that text is saved with the run.

### Resolved deferred entries

None. Both reports list none.

## Open questions

- [x] 1. CONV-1, FOUND-1: also cut the five texts at whole characters? — Yes. Item 5 alone keeps the saves working, but a
  title would then end in a replacement sign, and the note preview does not pass through that code.

## Plan

- [x] 1. Save and read local data without a network (LESS-1, CONV-2)
  Goal: the query client in `libs/app-react/src/lib/app-providers.tsx` sets `networkMode: "always"` for queries and
  mutations, with a `// WHY:` that the data is local and a network must not hold it back. The phone's client
  (`apps/mobile/src/app/_layout.tsx:104`) sets the same, so that it does not depend on a missing event.
  - Test in a new `app-providers.test.tsx` beside the file, with the real `AppProviders` and a stubbed route tree: after the
    window's `offline` event, a mutation succeeds and a query that was not cached gets its data. Fire `online` afterwards,
    since the library's online state is shared by the worker's tests.
  Constraints: no other option changes.
  Two effects are wanted. A model list opened offline fails at once and offers Retry, instead of loading until the network
  is back. The library stops refetching on reconnect (`query-core`, `src/queryClient.ts:604-607`); the desktop's sync has its
  own `online` listener and refreshes through the cache table.
  Done when: the new test fails on the old code and passes; the mobile tests and `bun run check:changed` pass.
  Commit: Save and read local data without a network (body: `Escapes: 38f3efef`)
  Depends on: none

- [x] 2. Never take an unread conversation for a missing one (CONV-2)
  Goal: `use-conversation-restore.ts` returns before `:92` while the read's data is `undefined`. Only a read that answered
  `null` means there is no row. An `// INVARIANT:` comment says so.
  - Test in `use-conversation-restore.test.tsx`, with the real save host and a query client that has the library's default
    `networkMode`: a stored conversation opened after `offline` keeps its row, and opens once `online` fires.
  Constraints: a missing row still opens a fresh conversation. Item 1 already prevents the held read in the apps; this
  guards the stored row whatever holds a read back, so the test must not use the option of item 1.
  Done when: the new test fails on the old code and passes; the `assistant-react` tests and `bun run check:changed` pass.
  Commit: Never take an unread conversation for a missing one (body: `Escapes: 50a786d5`)
  Depends on: none

- [x] 3. Keep the assistant running after a click on a web link (CONV-3)
  Goal: `subscribeToPageUnload` listens to `pagehide` only. An `// INVARIANT:` comment says why not `beforeunload`: it also
  fires when the page then stays, and shutdown is final.
  - The texts that name both events name `pagehide` only: `libs/assistant/README.md:95`,
    `libs/assistant-react/README.md:85`, and the comment in `apps/electron/src/window-close-coordinator.ts:5`.
  - Test in `assistant-chat-integration.test.tsx`, beside the `pagehide` cases: a `beforeunload` during a run leaves it
    streaming, and the next submit reaches the runtime.
  Constraints: the desktop's close handshake does not change; it asks the window to save and waits for the answer.
  Done when: the new test fails on the old code and passes; the `assistant-react` tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Keep the assistant running after a click on a web link (body: `Escapes: 623b10b0`)
  Depends on: none

- [x] 4. Keep a prompt that the assistant refuses (CONV-3)
  Goal: `useAIChatInput` no longer empties the prompt box on submit. An accepted message already empties it
  (`libs/assistant-react`, `state/conversation-run-stream.ts:124`, `submitTurn`), in the same tick.
  - `use-ai-chat-input.test.ts` asserts that an allowed submit leaves the text, instead of clearing it.
    The other two halves have tests already: `submitTurn` empties the prompt (`conversation-reducer-messages.test.ts`), and a
    refused submit does not dispatch it (`use-run-orchestration.test.ts`).
    A rendered `AssistantChat` test does not fit the package: a sibling's mock of `@koloda/ai-react` leaks to it.
  Constraints: `AssistantChat` is the hook's only caller. The phone's chat submits without it and does not change.
  Done when: the changed test fails on the old code and passes; the `ai-react` and `assistant-react` tests and
  `bun run check:changed` pass.
  Commit: Keep a prompt that the assistant refuses
  Depends on: 3

- [x] 5. Send whole characters from the native hosts to Rust (CONV-1)
  Goal: `toWire` (`libs/native-host/src/lib/wire.ts:54`), which every phone command goes through, replaces each half of a
  surrogate pair with U+FFFD, as NAPI does on the desktop. A `// WHY:` comment names Rust's refusal.
  - Tests in `wire.test.ts`: a lone first half and a lone second half are replaced, also inside conversation `state`, and
    whole emoji, flags included, stay.
  Constraints: use a regular expression; that the phone's Hermes has `String.prototype.toWellFormed` is not checked.
  Conversations already holding a half save again with this alone, so no stored row needs a repair.
  Done when: the new tests fail on the old code and pass; the `native-host` and mobile tests and `bun run check:changed`
  pass.
  Commit: Send whole characters from the native hosts to Rust (body: `Escapes: 7fcd9b77`)
  Depends on: none

- [x] 6. Cut long texts at whole characters (CONV-1, FOUND-1, per question 1)
  Goal: one helper in `libs/app` cuts a text at a length and leaves out a first half left at the end. The six cuts use it:
  the tool preview, the tool error, the conversation title, the run error details, the note preview, and a provider's error
  body.
  - Test the helper: a cut inside an emoji drops it, a cut right after it keeps it, and a short text is unchanged.
  Constraints: the limits stay. `libs/ai` runs in Electron's main process, where the root of `@koloda/app` cannot load, so
  the helper needs its own subpath, as `@koloda/app/titles` has. Joined emoji such as flags may still be cut between their
  parts; both parts are whole characters.
  Done when: the new tests, the `app`, `ai`, `assistant`, and `assistant-react` tests, and `bun run check:changed` pass.
  Commit: Cut long texts at whole characters
  Depends on: none

- [x] 7. Save what changed while a delete was failing (CONV-4)
  Goal: the persistence host (`conversation-persistence-host.ts`) remembers a change it skipped for a conversation under
  delete, and `rollback` schedules a save for it.
  - Test in `conversation-persistence-host.test.ts`, beside the rollback case: a change made between `beginDelete` and
    `rollback` is saved with no later change. One that is made before `commit` is never written.
  Constraints: a committed delete still blocks the id for good, and forgets the skipped change.
  Done when: the rollback case fails on the old code and passes; the `assistant` tests and `bun run check:changed` pass.
  Commit: Save what changed while a delete was failing (body: `Escapes: 7109f450`)
  Depends on: none

- [x] 8. Go on retrying saves after the app was suspended (CONV-4)
  Goal: when the flush of `suspend` (`assistant-engine.ts:140-148`) ends with a conversation still unsaved, its save is
  scheduled again, with the queue's usual growing pauses. A shutdown still stops after its attempts.
  - Test in `assistant-engine.test.ts`, beside the suspend case, with fake timers and a store that fails: once the store
    works again, the save lands with no further command, and after `shutdown` no write follows.
  - `libs/assistant/README.md` §Graceful shutdown says that suspend resumes the retries.
  Constraints: `flushAllBounded` keeps its limits for both callers. A conversation under delete is not scheduled.
  Done when: the suspend case fails on the old code and passes; the `assistant` and mobile tests, `bun run check:docs`, and
  `bun run check:changed` pass.
  Commit: Go on retrying saves after the app was suspended (body: `Escapes: 7fcd9b77`)
  Depends on: 7

## Outcome

All six findings are fixed.
Each item has a test that fails on the old code, except item 6, whose helper is new.

- The desktop and web apps read and save local data whether or not the computer has a network; the phone's client sets
  the same option.
  A model list opened offline fails at once and offers Retry.
- A conversation read that has not run no longer counts as a missing conversation, so nothing replaces the stored one.
- The assistant shuts down on `pagehide` only, so a click on a web link no longer ends it on the desktop.
- The prompt box is emptied by the accepted message, not by the submit, so a refused message stays.
- `toWire` replaces half of a character, which Rust refuses, and `cutText` keeps the six cut texts from holding one.
- A change made while a delete fails is saved, and a save that failed as the phone app went to the background is retried.
- Known limit, not deferred: on the web, the last save on closing a tab now starts at `pagehide` instead of the earlier
  `beforeunload`, so it has slightly less time.
  The desktop waits for that save.
- The audit's own failing tests for the Must-fix findings pass too.
  No app ran, so the desktop and phone checks are in `tasks/DEFERRED.md`.

Spec: none — the specs already describe this behavior; the code now follows them
Review: not run
Change rounds: 0

# Deferred Work

Work that finished tasks left undone on purpose.
Each entry is a skipped or needs-decision finding, an open question, or a handoff.
It names the archived task file it came from, its evidence, and why it was deferred.

This is not the backlog.
Work the human intends to do is in `tasks/BACKLOG.md`, and an item is in one of the two files, never both.
Nothing here is promised or ranked.
An entry leaves when a change resolves it, when it moves to the backlog, or when it is dropped with a reason.

Entries are grouped under one heading per package directory.
`agents/TASKS.md` (§Deferred work) holds the rules for the entry shape and for adding, reading, and removing entries.

## apps/electron

- Improvement, Later: no test runs the optimizer host's progress reporting, which reports only when progress moved.
  Evidence: at `b23dc2b7`, `apps/electron/src-rust/src/optimizer.rs:68` skips a report when `current` is unchanged;
  both host tests pass `|_, _| {}` on a history too small to train.
  Kind: skipped
  Source: `tasks/archive/rust-addons-tests-audit.md`, finding 1
  Deferred because: training a small history takes about 30 ms, under the 200 ms poll, so a test cannot reach the
  repeat check without control over timing.

## apps/mobile

- Handoff: run the hands-on device checks on an Android phone: feel, swipe frame rate, and release-build cold start.
  Evidence: at `118e4465`, device checks 13 and 14 in `apps/mobile/README.md` (§Device checks) are untested;
  the go verdict in `docs/decisions/MOBILE-HOST.md` rests on the emulator and is reopened if they fail.
  Kind: handoff
  Source: `tasks/archive/mobile-spike.md`, question 18
  Deferred because: no Android phone is available.

- Handoff: port the mobile app to iOS: the Swift Keychain vault, the iOS builds, and the device checks on an iPhone.
  Evidence: at `abb4c255`, `apps/mobile/app.json` lists Android only, and no Swift vault registers on iOS.
  It also answers whether uniffi-bindgen-react-native's async calls work on iOS.
  At `98d0c69e`, background sync registers through `expo-background-task`, which needs BGTaskScheduler set up on iOS.
  Kind: handoff
  Source: `tasks/archive/mobile-spike.md`, question 10
  Deferred because: no Mac with Xcode was available.

- Handoff: build the mobile app at the tip and run the device checks `mobile-app`, `mobile-lesson-parity`, and
  `mobile-settings` changed on the emulator.
  Evidence: at `f49ddbd3`, `nx run @koloda/mobile:build-android` last ran on `8ebd910b` (item 5), before items 6 to 10.
  Checks 8 (dark mode) and 10 (swipe hints), the long-card scroll check, and the Sync tab's join and status in
  `apps/mobile/README.md` (§Device checks) have not run.
  At `1c889d5d`, the debug build succeeded without running out of memory, but no check ran on it.
  `mobile-lesson-parity` added or changed the checks for typed answers, today's progress, the all-decks row and
  per-type starts, the init screen, session progress, and the leave confirmation; none has run.
  `mobile-settings` added or changed the checks for the Settings tab, the color scheme, the themes, the language,
  motion and timestamp formats, and learning settings, and moved the Sync checks under Settings → Sync; none has run.
  `mobile-sync` added the checks for background runs, Sync now, the attention dot and Sync row, inviting a device,
  the device list and removal, leaving, rejoining, Add or Replace, and continuing after a restore; none has run.
  It also needs a fresh native build: `expo-background-task`, `expo-task-manager`, and `expo-clipboard` are native.
  `mobile-cards` added the checks for a deck's cards, search and the state filter, the card view, editing, adding,
  reset and delete, and selecting cards; none has run, though `build-android` passed at `51641220`.
  `mobile-decks` added the checks for the Decks tab, adding, editing, and deleting a deck, and the default preset
  and template, and changed the tabs and the Lessons tab's empty state; none has run, though `build-android` passed
  at `5620099a`.
  `mobile-algorithms-templates` added the checks for the Presets and Templates tabs, both editors, reordering
  template rows by drag, adding, cloning, and deleting presets and templates, and changed the tabs check; none has
  run, though `build-android` passed at `0b61d6ac`.
  `mobile-card-browsing` added the checks for previewing a card, the "Filter and sort" screen, its filters, and its
  sort, and changed the search check; none has run, and `build-android` has not run since `0b61d6ac`.
  `mobile-ai-chat` added the checks for Settings → AI: the profile list, adding, editing, replacing a key, deleting,
  the plain HTTP warning, and the model allowlist; none has run, though `build-android` passed at `3e1be8cc`.
  It also needs a fresh native build: the façade gained the AI profile calls.
  At `03ccf844`, `mobile-assistant-chat` added the checks for the first run of the AI packages under Hermes, the
  Assistant tab, sending and streaming, Stop, a failed run and Retry, the background interrupt, the model picker, and
  deleting a conversation, and changed the tabs and the Presets and Templates checks to go through More; none has
  run, though `build-android` and a Metro bundle passed there.
  At `a4996681`, `mobile-assistant-tools` added the checks for the first tool call under Hermes, adding a deck,
  `get_app_info`, thinking rows, a canceled tool row, proposed cards, and a settings change and its Undo; none has
  run, though `build-android` and a Metro bundle passed there.
  It also needs a fresh native build: the façade gained `get_card_counts`, `get_deck`, and `add_cards`.
  At `b77ec359`, `mobile-assistant-help` added the checks for opening a link in a reply and Back, a link to a deleted
  deck, a link to the hotkey settings, and the assistant naming the phone's places; none has run, though a Metro
  bundle passed there.
  At `193a29cf`, `mobile-assistant-parity` added the checks for message times and Copy, revert and restore, the list's
  age and running and unread dots, clone, the recovery screen, and Settings → AI → Assistant; none has run, though a
  Metro bundle passed there.
  No profile's models have loaded under Hermes yet; `mobile-ai-chat` planned that as a gate, and
  `mobile-assistant-chat` deferred it with the rest (its question 1).
  At `f4e9c431`, `statistics` gave the façade `get_statistics` for the assistant's `get_statistics` tool and
  regenerated the bindings; no native build has run since, and no check covers the tool on the phone.
  Kind: handoff
  Source: `tasks/archive/mobile-app.md`
  Deferred because: the human runs every device check once the planned mobile features have shipped
  (`tasks/archive/mobile-lesson-parity.md`, question 4).

- Handoff: optimize a preset's weights on the phone.
  Evidence: at `0b61d6ac`, the mobile preset editor has no optimization (`docs/specs/ALGORITHMS.md` §Mobile App);
  desktop's runs on a worker of its own and reports progress through a JS callback
  (`apps/electron/src-rust/src/lib.rs`, `optimize_algorithm`), and mobile takes no callbacks from Rust
  (`apps/mobile/README.md` §Findings, 2026-11-25).
  Kind: handoff
  Source: `tasks/archive/mobile-algorithms-templates.md`, question 2
  Deferred because: it needs an optimizer worker in the façade and progress that JS polls for.

- Handoff: scroll the template editor while a dragged row nears the screen's top or bottom edge.
  Evidence: at `0b61d6ac`, `apps/mobile/src/components/draggable-row.tsx` moves a row only within what the screen
  shows; a longer move takes two drags with a scroll between them.
  Kind: handoff
  Source: `tasks/archive/mobile-algorithms-templates.md`
  Deferred because: scrolling while the finger rests needs a frame loop, and templates have few fields.

- Handoff: share the Rust host code the mobile façade copied from the desktop addon.
  Evidence: at `f49ddbd3`, `apps/mobile/README.md` (§Copies) lists the database worker and payload helpers in
  `apps/mobile/src-rust/src/lib.rs` and the sync host in `apps/mobile/src-rust/src/sync.rs`.
  At `98d0c69e`, `mobile-sync` copied every desktop sync host call but creating a space into `sync.rs`.
  At `22ae7cd1`, `mobile-ai-chat` copied the five AI profile calls into `lib.rs`.
  At `7fcd9b77`, `mobile-assistant-chat` copied the four conversation calls into `lib.rs`.
  At `a4996681`, `mobile-assistant-tools` copied `get_card_counts`, `get_deck`, and `add_cards` into `lib.rs`.
  At `f4e9c431`, `statistics` copied `get_statistics` into `lib.rs`.
  Kind: handoff
  Source: `tasks/archive/mobile-app.md`, question 5
  Deferred because: it is the same question as the Repository needs-decision entry on the desktop command path.

- Handoff: bring attached files and mentions to the phone's assistant.
  Evidence: at `193a29cf`, `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App) says the phone leaves them out.
  `mobile-assistant-tools` brought the tools, `mobile-assistant-help` app links, and `mobile-assistant-parity` the rest.
  They need a native file picker, the image and PDF input switches, and a mention picker.
  `docs/specs/AI-PROVIDERS.md` is at 16,291 of 16,384 bytes, so that task splits it first.
  Kind: handoff
  Source: `tasks/archive/mobile-assistant-chat.md`
  Deferred because: `mobile-assistant-chat` brought only the chat; parity is the second task `mobile-ai-chat` named.

- Handoff: allow plain HTTP in mobile release builds, for a sync server or an AI server on the local network.
  Evidence: at `3e1be8cc`, Android blocks cleartext traffic in release builds by default, and `apps/mobile/app.json`
  does not allow it; debug builds do.
  Kind: handoff
  Source: `tasks/archive/mobile-ai-chat.md`, question 5
  Deferred because: it is decided with the release-build work, for sync and AI together.

- Handoff: an Android build job in CI.
  Evidence: at `f49ddbd3`, `bun run check:push` and the CI job `checks` run the mobile Jest tests, typecheck, and
  `koloda-mobile`'s Rust tests on the desktop target, but nothing cross-builds for Android or runs Gradle.
  Nothing bundles the JS either: the debug build loads it from Metro, so at `3e1be8cc` a bundle that failed on
  `node:fs` passed every check; `mobile-assistant-chat` found it with `npx expo export --platform android`.
  Kind: handoff
  Source: `tasks/archive/mobile-app.md`, question 6
  Deferred because: the job needs the Android SDK, NDK, and a JDK on the runner, and is a CI task of its own.

- Handoff: reorder template fields and layout rows by drag reliably on mobile.
  Evidence: on 2026-12-01 a hand drag on the emulator reordered the second field but not the first.
  At `6e5ee806`, each row's `onLayout` in `apps/mobile/src/components/draggable-row.tsx` copies the shared `layouts`
  array from JS and sets its own entry; a JS read returns the old array until the UI thread applies the write,
  so rows laid out in the same tick overwrite each other.
  `mobile-emulator-fixes` item 1 fixed the same pattern in the lesson card.
  Kind: handoff
  Source: `tasks/archive/mobile-emulator-fixes.md`, question 2
  Deferred because: the human takes it later.

- Handoff: remove the leave-lesson dialog's empty message area on mobile.
  Evidence: at `6e5ee806`, `apps/mobile/src/lesson/use-leave-confirmation.ts` passes no message to `Alert.alert`,
  and React Native's Android alert always sets one (`''`), so an empty area shows.
  Desktop's dialog has no title or message, only "Continue studying" and "Close".
  Kind: handoff
  Source: `tasks/archive/mobile-emulator-fixes.md`, question 1
  Deferred because: the human takes it later.

## crates/koloda-server

- Product decision, Later: 100 wrong pairing codes a minute, server-wide, lock pairing for every space.
  Evidence: at `3e7db94e`, `crates/koloda-server/src/pairing.rs:29-31` and `:256-272`: ten addresses at two wrong
  codes a second keep previews and claims refused for all spaces, with no token.
  Kind: skipped
  Source: `tasks/archive/sync-correctness-security.md`, finding 9
  Deferred because: `crates/koloda-sync-proto/PROTOCOL.md` §Pairing states the limit and accepts it.

## crates/koloda-sync

- Risk, Later: a bootstrap under a bounded tick restarts each tick, so a snapshot past one tick's budget never ends.
  Evidence: at `1c0661bb`, `crates/koloda-sync-proto/PROTOCOL.md:1375-1377` states the limit;
  the desktop host does not call `Engine::tick`.
  At `98d0c69e`, the mobile host ticks in the background but skips while the space downloads
  (`apps/mobile/src-rust/src/sync.rs`, `is_tick_due`), so the download runs only while the app is open.
  The report gave R findings no severity.
  Kind: skipped
  Source: `tasks/archive/sync-audit-fixes.md`, finding R2
  Deferred because: the mobile host avoids it by not ticking through a download (`tasks/archive/mobile-sync.md`,
  question 5).

- Handoff: no test forces an upload nudge to land between a fetch's `404` and its deferral.
  Evidence: at `1c0661bb`, the engine releases waiting fetches after a running cycle ends
  (`crates/koloda-sync/src/attachments.rs:136`); the harness has no hook between the `404` and the deferral.
  Kind: handoff
  Source: `tasks/archive/sync-late-images.md`
  Deferred because: forcing the order needs an engine hook after `note_upload` (`crates/koloda-sync/src/engine.rs`);
  the harness's `Fault::After` and request observer cannot, since socket messages are handled on their own task.

- Improvement, Later: a pending credential is stored two ways.
  Evidence: at `162eced7`, a claim or a creation keeps its nonce in `sync_enrolling`
  (`crates/koloda/src/repo/sync/mod.rs:131-229`); a fork keeps it in `sync_state.fork_nonce`
  (`crates/koloda/src/repo/sync/switch.rs:74-97`, `crates/koloda-sync/src/fork.rs`).
  Both pair it with `sync.pending_token.<nonce>`.
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/sync-engine-architecture.md`, finding 3
  Deferred because: no archived finding or fix commit traces to the difference, and the review proposed nothing.

- Improvement, Later: `crates/koloda-sync/src/engine.rs` is the hot file.
  Evidence: at `99e4fdf2`, it changed in 35 of 62 engine-source commits; 12 of those touched 6 or more engine files.
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/sync-engine-architecture.md`, finding 5
  Deferred because: the review proposed nothing; the task took the cycle-ending and restore jobs out of it.

## crates/koloda-sync-proto

- Improvement, Later: `PROTOCOL.md` moves with nearly every engine change.
  Evidence: at `99e4fdf2`, 55 of 62 engine-source commits (89%) edit `crates/koloda-sync-proto/PROTOCOL.md`,
  and 127 of the sync area's 187; the file has 2,050 lines at `162eced7`.
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/sync-engine-architecture.md`, finding 6
  Deferred because: splitting the contract is a protocol-area question, outside the reviewed area.

- Handoff: deletes cascade in one transaction; chunked `sync_delete_jobs` are a later optimization.
  Evidence: at `1c0661bb`, `crates/koloda-sync-proto/PROTOCOL.md:474`, `:528`, and `:1869` say chunked deletes may come
  later; until then a space below its disk reserve refuses every push, deletes included (`sync-holds` Outcome).
  Kind: handoff
  Source: `tasks/archive/sync-apply.md`
  Deferred because: a later scale task; v1 accepts the cost under the writer lock.

- Handoff: a per-device download policy for images (always, on unmetered networks, on demand).
  Evidence: at `1c0661bb`, `crates/koloda-sync-proto/PROTOCOL.md:1757-1758`: "Until device policy exists, every queued
  fetch runs."
  The mobile app downloads every image too (`docs/specs/SYNC.md` §Platform Availability); the policy is to become a
  setting.
  Kind: handoff
  Source: `tasks/archive/media-audit.md`
  Deferred because: left for the mobile phase (`sync-transport` Out); `mobile-app` kept images always downloading.

## libs/assistant-react

- Handoff: apply a language that `change_settings` saved while its run was canceled to the open app.
  Evidence: at `234731c3`, `libs/assistant-react/src/lib/runs/settings-change-notification.ts` passes unknown values
  when a run ends mid-save, and the shell then refreshes the rows without setting `langAtom`, which the saved row
  never feeds (`libs/app-react/src/lib/hooks/use-global-sync.ts`).
  Kind: handoff
  Source: `tasks/archive/assistant-change-settings.md`
  Deferred because: a fix needs the binder to report a save that lands after its run ended; the shell's refresh on
  cancel can run before the save, and only an unchecked call input says whether the language changed.

- Improvement, Later: a run's terminal status enters the store from the UI or the shell, then again from the engine.
  Evidence: at `467d8b36`, user cancel writes `cancelRun` and `markRead` itself
  (`libs/assistant-react/src/lib/runs/use-assistant-session.ts:74-78`), and shutdown writes `interruptRun`
  (`runs/use-assistant-engine-host.ts:20-21`); the engine then repeats it, and `transitionRun` ignores the repeat
  (`state/conversation-run-lifecycle.ts:58`).
  Retry eligibility is checked three times: `hasRetryableTurn` (`runs/use-run-orchestration.ts:63`),
  an untyped read in `libs/assistant/src/lib/conversation-runtime.ts:279-281`, and `transitionRun`.
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/assistant-chat-runs-architecture.md`, finding F1
  Deferred because: the duplicate writes are harmless; take it when a change to cancel or shutdown is planned.

- Improvement, Later: outside the engine path, marking a conversation dirty is still a manual touch beside each change.
  Evidence: at `467d8b36`, 39 lines in 8 non-test files of `libs/assistant-react/src` name a touch helper,
  imports and definitions included; the restore path touches four times (`persistence/use-conversation-restore.ts`).
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/assistant-chat-runs-architecture.md`, finding F3
  Deferred because: dirty derived from `conversationsAtom` identity was not taken (`agents/ASSISTANT-MAP.md`).

- Improvement, Later: four `persistence/` files import from `runs/`, and the shell keeps four module slots.
  Evidence: at `467d8b36`, `libs/assistant-react/src/lib/persistence/conversation-write-adapter.ts:3-5`,
  `use-conversation-persistence.ts:3`, `use-conversation-restore.ts:6` and `use-conversation-save-host.ts:11-12`
  import `runs/assistant-engine-instance.ts` or `runs/assistant-persistence-host.ts`.
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/assistant-chat-runs-architecture.md`, finding F4
  Deferred because: the human kept the import direction and the module slots; the map now names the host's file.

- Improvement, Later: the engine event adapter knows one tool by name.
  Evidence: at `467d8b36`, `libs/assistant-react/src/lib/runs/add-deck-query-invalidation.ts:35` checks
  `ASSISTANT_TOOL_SPECS.add_deck.name`.
  The architecture review gave findings no classification or severity.
  Kind: skipped
  Source: `tasks/archive/assistant-chat-runs-architecture.md`, finding F4
  Deferred because: the review called it a note, not a finding to act on.

## libs/db-sqlite

- Improvement, Later: web keeps a second implementation of every repo, and audit after audit finds a host-only defect.
  Evidence: at `99e4fdf2`, `libs/db-sqlite` has 1,718 source lines and 3,464 test lines.
  Host-difference findings appear in 12 audits.
  The web-only defects include templates T5, cards C11, and host-desync HD1.
  26 of the 80 commits that touch `libs/db-sqlite/src` also touch the Rust side.
  Kind: skipped
  Source: `tasks/archive/host-persistence-architecture.md`, finding F3
  Deferred because: shared `.sql` files fit no read both hosts run (§Rejected designs of
  `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`), and a WASM `koloda` for web needs a new decision.
  Rule disagreements are covered by the shared rule cases.

## libs/ui

- Improvement, Later: the tooltip surface measures itself after every render.
  Evidence: at `1c0661bb`, `libs/ui/src/lib/primitives/overlay/tooltip/tooltip-surface.tsx:42-44` has a layout effect
  with no dependency list, and no comment says why.
  Kind: skipped
  Source: `tasks/archive/ui-audit.md`, finding 17
  Deferred because: React Aria moves the arrow by re-rendering with a new offset, which a dependency list or the
  `ResizeObserver` would miss; it runs only while a tooltip is open.

- Improvement, Later: `motionSettingAtom` is typed `string`, with `""` as a sentinel.
  Evidence: at `1c0661bb`, `libs/ui/src/lib/hooks/use-motion-settings.ts:5` is `atom("")`.
  Any value but `"on"` or `"off"` means System, and `libs/settings-react/src/lib/wire-ui-preferences.ts:75` relies on
  `""` as "not wired yet".
  Kind: skipped
  Source: `tasks/archive/ui-audit.md`, finding 25
  Deferred because: `@koloda/app` has no motion union to type it with, and its sibling atoms are untyped too.
  `mobile-settings` moved it to `libs/core-react/src/lib/atoms.ts`, so the mobile app can read it.

## Repository

- Improvement, Later: the desktop command path restates the data command list in eight files.
  Evidence: at `99e4fdf2`, `updateTemplate` is written by hand in ten places; six of them, from
  `apps/electron-react/src/app/queries.ts:136` to `apps/electron/src-rust/src/lib.rs:482`, forward the same payload.
  Adding the attachment commands touched all eight files in each of `5cce133d`, `aba158b9`, and `b6714ae7`.
  Data commands use three argument conventions (`apps/electron/IPC.md:24`), and every NAPI method takes and returns
  `serde_json::Value`.
  Options: A, do nothing; B, one argument convention, `KolodaDb` derived from `DataIpc`, and one forwarder in main
  (about 4 commits, roughly −250 lines); C, one typed dispatch in Rust with TS types generated from it
  (about 10 commits, a new dependency, reverses `ipc-typed-contract`).
  Kind: needs-decision
  Source: `tasks/archive/host-persistence-architecture.md`, finding F4
  Deferred because: it waited for the mobile host verdict, now a go (`docs/decisions/MOBILE-HOST.md`); the go keeps
  a second Rust façade over the command list, which is evidence for C that B would have to be redone against.

- Risk, Later: the conversation list query loads every conversation's full state on both hosts.
  Evidence: at `1c0661bb`, web selects and parses `state` per row (`libs/db-sqlite/src/lib/conversations.ts:20-28`), and
  desktop derives `hasTurns` in the renderer from every full row (`apps/electron-react/src/app/queries.ts:70`).
  Kind: skipped
  Source: `tasks/archive/assistant-conversation-list-audit.md`, finding 10
  Deferred because: no cost is measured, and a summary column should cover `hasTurns` and `isUnread` at once, with a
  schema change on both hosts (question 3).

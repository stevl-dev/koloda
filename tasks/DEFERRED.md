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

- Handoff: share the sync host calls and the database worker the mobile façade copied from the desktop addon.
  Evidence: at `33a15cf8`, `apps/mobile/README.md` (§Copies) lists the database worker and payload helpers in
  `apps/mobile/src-rust/src/lib.rs` and the sync host in `apps/mobile/src-rust/src/sync.rs`, copied from
  `apps/electron/src-rust`.
  At `98d0c69e`, `mobile-sync` copied every desktop sync host call but creating a space into `sync.rs`.
  `typed-host-commands` moved the data calls into `crates/koloda-host`; the sync host calls stayed out of it.
  Kind: handoff
  Source: `tasks/archive/mobile-app.md`, question 5
  Deferred because: sync host calls have a thread of their own, network waits, and pushed events, so they do not fit
  `koloda_host::dispatch` (`tasks/archive/typed-host-commands.md`, question on sync host calls).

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

## crates/koloda

- Handoff: keep the order of a conversation's `runs` when desktop and mobile save it.
  Evidence: at `727ff61a`, `crates/koloda/src/repo/conversations.rs` (`set_conversation`) stores
  `input.state.to_string()` from a `serde_json::Value`, and nothing enables `serde_json`'s `preserve_order`
  (`cargo tree -e features -i serde_json -p koloda`), so object keys are saved sorted.
  Run ids are v4 UUIDs (`generateUUID`, `libs/app/src/lib/utility.ts`), so a saved row's last `runs` key is not its
  latest run; `conversationIsUnread` and the `V20` backfill read that order, and restore may too.
  New saves are unaffected: the save computes the summary from the in-memory state.
  Kind: handoff
  Source: `tasks/archive/conversation-list-summary.md`
  Deferred because: found during the task and outside its scope; what restore reads from the run order needs checking.

## crates/koloda-server

- Product decision, Later: 100 wrong pairing codes a minute, server-wide, lock pairing for every space.
  Evidence: at `3e7db94e`, `crates/koloda-server/src/pairing.rs:29-31` and `:256-272`: ten addresses at two wrong
  codes a second keep previews and claims refused for all spaces, with no token.
  Kind: skipped
  Source: `tasks/archive/sync-correctness-security.md`, finding 9
  Deferred because: `crates/koloda-sync-proto/PROTOCOL.md` §Pairing states the limit but not whether v1 accepts
  the lockout; the human kept it open.

## crates/koloda-sync

- Handoff: no test forces an upload nudge to land between a fetch's `404` and its deferral.
  Evidence: at `1c0661bb`, the engine releases waiting fetches after a running cycle ends
  (`crates/koloda-sync/src/attachments.rs:136`); the harness has no hook between the `404` and the deferral.
  Kind: handoff
  Source: `tasks/archive/sync-late-images.md`
  Deferred because: forcing the order needs an engine hook after `note_upload` (`crates/koloda-sync/src/engine.rs`);
  the harness's `Fault::After` and request observer cannot, since socket messages are handled on their own task.

## crates/koloda-sync-proto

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

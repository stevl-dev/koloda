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

- Handoff: run the desktop checks for card audio and video, and send a large video from one device to another.
  Evidence: at `a0c528cd`, no app ran in `card-audio-video`.
  Unchecked: drop, paste, and pick audio and video into a markdown field; play and seek them in card preview and a
  lesson; Space on a focused player; a file past its cap or of another format; the cards table icons; the web demo's
  error; and a 500 MiB video uploading and downloading through a real sync server.
  Kind: handoff
  Source: `tasks/archive/card-audio-video.md`
  Deferred because: the human chose to run the checks after landing.

## apps/mobile

- Handoff: offer the phone the intro lesson, the grade hints, and the Lessons tab's next due time.
  Evidence: at `0f9d1241`, `docs/specs/ONBOARDING.md` (§Mobile App) says the phone has no onboarding, and
  `docs/specs/LESSONS.md` (§Mobile App) says the Lessons tab does not say when the next card comes due.
  Kind: handoff
  Source: `tasks/archive/onboarding.md`, question 5
  Deferred because: the human kept mobile onboarding out of this task.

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
  After `7b1e4398`, the leave-lesson dialog calls Android's dialog module directly
  (`apps/mobile/src/lesson/use-leave-confirmation.ts`), so iOS needs a dialog of its own there.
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
  At `b9433d94`, the CI workflow `Android` built the release APK for `arm64-v8a`; no device check ran on it.
  At `b81d46b0`, `share-sync-host` moved the phone's sync host into `koloda_host::sync`; the Sync checks cover it, and
  none has run.
  At `42c02dbd`, `mobile-optimizer` added the check for optimizing a preset's weights, which also times a run on
  the phone; none has run, though the Android workflow and a Metro bundle passed there.
  It also needs a fresh native build: the façade gained the optimizer calls.
  After `4aac25cb`, release builds allow plain http, and the phone refuses an AI base URL on http to a public host.
  The Settings → AI check changed and a release-build chat over http to the local network was added; none has run.
  It also needs a fresh native build: `plugins/with-cleartext-traffic.js` changes the manifest.
  At `e2c5556f`, `image-download-policy` added the checks for Settings → Sync's "Download images": Always, Not on
  mobile data with a network change and a background run, and When shown; none has run.
  It also needs a fresh native build: `@react-native-community/netinfo` is native, and the façade gained the image
  policy calls.
  At `c8c95868`, `mobile-assistant-attachments` added the checks for attaching files in the assistant, the image and
  PDF input switches, and mentions; none has run.
  It also needs a fresh native build: `expo-document-picker` is native.
  At `ddfdec45`, `statistics-parity` added the overdue cards and the cards added to the assistant's
  `get_statistics` summary, read through the façade; no native build has run since, and no check covers them.
  At `a0c528cd`, `card-audio-video` added the checks for "Download audio and video", audio and video playback in the
  card view, its preview, and a lesson, When shown for audio and video, and no new permission; none has run.
  It also needs a fresh native build: `expo-audio` and `expo-video` are native.
  At `0a14470e`, `card-bulk-reset` changed the checks for the card view's reset, which now asks first, and for
  selecting cards, which gained a bulk reset; none has run, though a Metro bundle passed there.
  At `26131eb1`, `lesson-skip-empty-fields` added the check for empty optional fields in a lesson and in Preview;
  it has not run, though `bun run check:push` passed there.
  At `991d423d`, `typed-answer-diff` added the checks for the wrong, extra, and missing marks on a lesson card,
  the "empty" label, and the Typed answers options under Settings → Learning; none has run.
  At `590fa22f`, `reschedule-on-apply` added the checks for "Reschedule due dates" on the optimization screen and in
  the preset editor; none has run, though `bun run check:push` passed there.
  Kind: handoff
  Source: `tasks/archive/mobile-app.md`
  Deferred because: the human runs every device check once the planned mobile features have shipped
  (`tasks/archive/mobile-lesson-parity.md`, question 4).

## libs/ai

- Handoff: let an Anthropic profile sign in with the user's Claude subscription, alongside the Console API key.
  Evidence: at `4c1ebffb`, `libs/ai/src/lib/providers/anthropic.ts` takes only an API key, and
  `tasks/archive/anthropic-provider.md` (§Scope, Out) leaves subscription sign-in out.
  Checked on 2026-12-08: Anthropic's Agent SDK overview says "Unless previously approved, Anthropic does not allow
  third party developers to offer claude.ai login or rate limits for their products, including agents built on the
  Claude Agent SDK", and the Claude Code legal and compliance page tells Agent SDK developers to use API keys.
  OpenCode 2.2.3 ships a subscription route that runs the user's own `claude` program through the Agent SDK,
  but no approval from Anthropic was found for it.
  Kind: handoff
  Source: `tasks/archive/anthropic-provider.md`
  Deferred because: Anthropic's terms forbid it until Anthropic approves it for Koloda in writing.

## libs/app-react

- Handoff: add a permanent entry for replaying the intro lesson.
  Evidence: at `0f9d1241`, `docs/specs/ONBOARDING.md` (§Offering the Intro) says there is no way to replay it once
  skipped or completed.
  Kind: handoff
  Source: `tasks/archive/onboarding.md`, question 3
  Deferred because: the human chose not to ship a replay entry yet.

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

## libs/srs-react

- Handoff: run the web and desktop checks for the cards table's scheduling columns.
  Evidence: at `354217c5`, no app ran in `cards-table-scheduling-columns`.
  Unchecked: showing the columns from the columns menu, sorting by lapses with untouched cards last,
  the review totals after a lesson closes and after a reset, and the Russian column names.
  Kind: handoff
  Source: `tasks/archive/cards-table-scheduling-columns.md`
  Deferred because: the human chose to land before running the checks.

- Handoff: run the web checks for the typed-answer diff and its learning settings.
  Evidence: at `991d423d`, no app ran in `typed-answer-diff`.
  Unchecked: the wrong, extra, and missing marks by character and by word, the diff turned off,
  the "empty" label, saving the Typed answers options, and an assistant change to one of them with its undo.
  Kind: handoff
  Source: `tasks/archive/typed-answer-diff.md`
  Deferred because: the human chose to land before running the checks.

- Handoff: run the desktop and web checks for rescheduling due dates.
  Evidence: at `590fa22f`, no app ran in `reschedule-on-apply`.
  Unchecked on desktop: Apply with "Reschedule due dates" on moves review cards' due dates and today's lesson count,
  Apply with it off keeps them, the option is on again when the dialog reopens, and the editor offers it only for
  retention or maximum interval and reschedules on Save. Unchecked on web: the editor never offers it.
  Kind: handoff
  Source: `tasks/archive/reschedule-on-apply.md`
  Deferred because: the human chose to land before running the checks.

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

## apps/design-system

- Handoff: look at the review columns of the design system's cards table.
  Evidence: at `989bf52c`, the design system app did not run in `web-design-system-fixes`.
  Unchecked: on `/decks`, in the sample deck's cards table, the reviews, time, and average time columns, once turned on,
  show values for studied cards.
  Kind: handoff
  Source: `tasks/archive/web-design-system-fixes.md`, item 4
  Deferred because: the human landed without reporting this check.

- Handoff: check the title bar's theme select in the design system app.
  Evidence: at `bac1d616`, `apps/design-system/src/components/theme-select.tsx` saves through
  `useInterfaceSettingWrite`, and the app, which has no tests, did not run in `settings-fixes`.
  Unchecked: with a light theme showing, picking a dark one switches the app to it, and back.
  Kind: handoff
  Source: `tasks/archive/settings-fixes.md`, item 6
  Deferred because: the human landed without reporting this check.

## apps/electron

- Handoff: run the desktop checks for the sync status lines about changes that wait for the operator or an app update.
  Evidence: at `416ced0e`, no app ran in `sync-engine-server-fixes`; new spaces do not reach either state, so set the
  kind's row in the `write_schema` table of a throwaway space's database while the server is stopped.
  Unchecked: with `decks` at 1, moving a deck shows the operator line and leaves the indicator as it was, and deleting
  that deck clears the line; with `decks` at 3, renaming a deck shows the app update line; both read well in Russian.
  Kind: handoff
  Source: `tasks/archive/sync-engine-server-fixes.md`, question 1
  Deferred because: no app ran in the task, and the human landed without reporting these checks.

- Handoff: run the desktop checks for FLAC, AAC, and audio-only WebM card audio.
  Evidence: at `bc1d46bc`, no app ran in `card-audio-formats`; the picker's accepted types come from
  `CARD_MEDIA_MIMES` in `libs/srs/src/lib/attachments.ts`.
  Unchecked: the file picker lists `.flac`, `.aac`, and `.weba`/`.webm` files; paste, drop, and pick insert each;
  each shows the audio player in card preview and a lesson, and plays; a WebM with video still shows the video player.
  Kind: handoff
  Source: `tasks/archive/card-audio-formats.md`, question 1
  Deferred because: the human chose to land without device checks.

- Handoff: run the desktop checks for card audio and video, and send a large video from one device to another.
  Evidence: at `a0c528cd`, no app ran in `card-audio-video`.
  Unchecked: drop, paste, and pick audio and video into a markdown field; play and seek them in card preview and a
  lesson; Space on a focused player; a file past its cap or of another format; the cards table icons; the web demo's
  error; and a 500 MiB video uploading and downloading through a real sync server.
  Kind: handoff
  Source: `tasks/archive/card-audio-video.md`
  Deferred because: the human chose to run the checks after landing.
- Handoff: run the desktop checks for card images stored as files, and sync an image over 5 MiB to another device.
  Evidence: at `388b3fbd`, no app ran in `card-images-in-files`.
  Unchecked: paste, drop, and pick a 50–100 MB image, and see it in card preview, a lesson, and the cards table; a
  101 MB image refused with the image cap message; an image embedded from a link; the web demo still refusing an
  image over 5 MB; and an image over 5 MiB going up in chunks and down on another device through a real sync server.
  Kind: handoff
  Source: `tasks/archive/card-images-in-files.md`
  Deferred because: the human chose to land before running the checks.
- Handoff: run the desktop checks for SVG card images.
  Evidence: at `1902bdc5`, no app ran in `card-svg-images`.
  Unchecked: paste, drop, pick, and embed an SVG, and see it sharp in card preview, a lesson, and the cards table;
  an SVG without the SVG namespace refused with the format error; a stored SVG with a script opened at its
  `koloda-media://` URL running nothing; and an SVG with no viewBox and no width or height.
  Kind: handoff
  Source: `tasks/archive/card-svg-images.md`, question 3
  Deferred because: the human chose to land before running the checks.
- Handoff: run the desktop checks for the second media audit's fixes, on Linux or macOS and on Windows.
  Evidence: at `59aa2d89`, only the `card-images` e2e spec ran in `media-audit-fixes`; no Windows machine was at hand.
  Unchecked: on Windows, adding a card image, audio, and video at all (`place` no longer syncs the folder there);
  a second window keeps loading cards and images while a large video is added; an MKV dropped into a field shows
  "This file format isn't supported".
  Kind: handoff
  Source: `tasks/archive/media-audit-fixes.md`, question 3
  Deferred because: the human chose to land before running the checks.

- Handoff: run the desktop checks for the unsaved data fixes.
  Evidence: at `0e4eb1ed`, no app ran in `unsaved-data-fixes`; unit tests send the window's `offline` and `beforeunload`
  events themselves, so that a real Electron window gets them as assumed is not seen.
  Unchecked, with the network turned off while the app is open: the grades of a closed lesson count in today's totals; an
  older conversation opens with its messages and still has them after a restart; a model list not loaded yet fails at once
  with Retry.
  Unchecked with a network: a click on a web link in a reply opens the browser, a streaming answer goes on, and the next
  message is sent; quitting during an answer keeps its partial text, marked interrupted.
  Kind: handoff
  Source: `tasks/archive/unsaved-data-fixes.md`, items 1 to 4
  Deferred because: the human landed without reporting these checks.

- Handoff: run the two-device checks for the sync data loss fixes.
  Evidence: at `3b921c92`, no app ran in `sync-data-loss-fixes`; its tests drive the engine against the real server.
  Unchecked, on a desktop and a second desktop or a phone, B being offline at first each time:
  A deletes a deck's algorithm with a successor and syncs, picks another algorithm for the deck, grades a card, and
  syncs, and once B is online both show A's pick and the grade;
  B renames an algorithm and adds a deck on it while A deletes that algorithm with a successor and syncs, and once B is
  online both show the new deck on the successor.
  Unchecked, with the server stopped: A adds a card and then edits it, the operator restores a backup in heal mode, and
  after both sync B shows the edited text.
  Kind: handoff
  Source: `tasks/archive/sync-data-loss-fixes.md`, items 1 to 3
  Deferred because: the human landed without reporting these checks.

- Handoff: run the two-device checks for the sync recovery fixes.
  Evidence: at `d188a23f`, no app ran in `sync-recovery-fixes`; its tests drive the engine against the real server.
  Unchecked, on a desktop and a second desktop or a phone, A leaving the space first each time:
  A renames a deck, B then renames the same deck and syncs, and once A joins again both show B's name;
  A adds a card with an image, and once A joins again B shows the card and its image.
  Kind: handoff
  Source: `tasks/archive/sync-recovery-fixes.md`, items 1 and 7
  Deferred because: the human landed without reporting these checks.

- Risk, Should-fix: the app has no icon on any platform.
  Evidence: at `2dadcb9b`, `apps/electron/electron-builder.yml` names `build/icon.icns`, `build/icon.ico`, and
  `build/icons`, and `apps/electron/build/` does not exist, so electron-builder uses Electron's icon with a warning.
  The only Koloda artwork is the wordmark in `libs/ui/src/lib/ui/koloda-logo.tsx`.
  Kind: skipped
  Source: `tasks/archive/desktop-app-fixes.md`, finding FOUND-1
  Deferred because: the human deferred it; there is no icon artwork yet.

- Handoff: run the desktop checks for the desktop app fixes, on Linux or macOS and on Windows.
  Evidence: at `2dadcb9b`, only the `zoom` and `card-images` e2e specs ran in `desktop-app-fixes`; the 50 pixels per step
  in `apps/electron-react/src/app/use-electron-zoom.ts` are an estimate that nobody has measured.
  Unchecked: Ctrl with one mouse wheel notch gives one zoom step, and a short trackpad pinch a step or two; a pasted
  screenshot shows in a card field, and the `pastes` folder in the user-data directory is empty afterwards.
  Unchecked on Windows, without Developer Mode: `nx run @koloda/electron:build` succeeds, the properties of the installed
  `KOLODA.exe` say KOLODA, and a first start creates `%LOCALAPPDATA%\koloda\koloda.db`.
  Kind: handoff
  Source: `tasks/archive/desktop-app-fixes.md`, items 1, 3, 4, and 5
  Deferred because: the human chose to land before running the checks, and no Windows machine was at hand.

- Handoff: run the desktop check for the assistant's image formats.
  Evidence: at `6e2b5f19`, only unit tests and the shared cases ran in `ai-providers-fixes`.
  Unchecked: attaching an `.avif` file in the assistant shows an error that names PNG, JPEG, GIF, and WebP, and a
  `.webp` file attaches.
  Kind: handoff
  Source: `tasks/archive/ai-providers-fixes.md`, item 2
  Deferred because: the human landed without reporting this check.

## apps/electron-e2e

- Risk, Later: no e2e case inserts or plays a card video.
  Evidence: at `4a9cf3282`, `apps/electron-e2e/src/card-audio.spec.ts` drives a WAV file only. Video takes the same
  insert path and the same player code (`libs/srs-react/src/lib/lessons/use-attachment-images.ts`).
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding GCE-8
  Deferred because: it needs an encoded video file in the repository, while the test can write a WAV itself.

## apps/electron-react

- Handoff: check on desktop that joining a space at first setup clears a leftover onboarding state.
  Evidence: at `79b589ba`, `apps/electron-react/src/components/setup.tsx` removes the state once the join succeeds.
  The app's tests run without a DOM, so none covers that write.
  Unchecked: with `koloda-onboarding` set to a skipped intro and no database, join a space, quit during the download,
  and start again; the key is gone, and no intro or grade hint shows.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`, item 8
  Deferred because: the human landed without reporting this check.

## apps/mobile

- Handoff: run the phone and desktop checks for the sync screens fixes.
  Evidence: at `1a8df1a2`, no app ran in `sync-screens-fixes`; component tests cover each text and the name check.
  Unchecked on the phone: with the space's quota set below its size, a changed card brings the Settings tab's dot, and
  Settings → Sync says the space is full; a 101-character device name is refused with the limit; the join preview shows
  the size with its unit, also in Russian; a video held back on mobile data shows as "1 file waits to download".
  Unchecked on desktop: a video that uploads shows as "1 file waits to upload".
  Kind: handoff
  Source: `tasks/archive/sync-screens-fixes.md`, items 1 to 4
  Deferred because: the human landed without reporting these checks.

- Handoff: run the phone checks for the sync status lines about changes that wait for the operator or an app update.
  Evidence: at `416ced0e`, no app ran in `sync-engine-server-fixes`; the desktop handoff from the same task says how to
  reach both states.
  Unchecked: Settings → Sync shows each line apart from "changes wait to upload", in English and Russian.
  Kind: handoff
  Source: `tasks/archive/sync-engine-server-fixes.md`, question 1
  Deferred because: no app ran in the task, and the human landed without reporting these checks.

- Handoff: run the phone checks for FLAC, AAC, and audio-only WebM card audio synced from desktop.
  Evidence: at `bc1d46bc`, no app ran in `card-audio-formats`; `expo-audio` plays through Media3 1.9.1 on Android
  and AVFoundation on iOS, which plays no WebM.
  Unchecked: after a sync, each shows the play button in the card view and a lesson and plays on Android;
  on iOS, a WebM shows its alt text (`apps/mobile/README.md`, the audio check).
  Kind: handoff
  Source: `tasks/archive/card-audio-formats.md`, question 1
  Deferred because: the human chose to land without device checks.

- Handoff: run the phone checks for SVG card images synced from desktop.
  Evidence: at `1902bdc5`, no app ran in `card-svg-images`; `apps/mobile/src/cards/card-image.tsx` sizes an image from
  the decoded `image.width` and `image.height`.
  Unchecked: after a fresh native build and a sync, an SVG shows in the card view and a lesson; one with no viewBox and
  no width or height shows at a usable size.
  Kind: handoff
  Source: `tasks/archive/card-svg-images.md`, question 3
  Deferred because: the human chose to land before running the checks.

- Handoff: give the phone the deck tree, moving a deck, and the Cards tab's choice of this deck or its subdecks.
  Evidence: at `24941ef7`, the phone lists decks flat (`apps/mobile/src/components/decks-list.tsx`), as
  `docs/specs/LESSONS.md` (§Mobile App) says for lessons; `docs/specs/DECKS.md` (§Mobile App) says so since
  `decks-audit-fixes`. `docs/specs/CARDS.md` (§Mobile App) says a deck opens its own cards only.
  Kind: handoff
  Source: `tasks/archive/nested-decks.md`, question 9
  Deferred because: the human kept the phone out of this task.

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

- Handoff: fix the screen layouts that break on an iPhone in the release build.
  Evidence: at `1c484138`, `apps/mobile/README.md` (§Findings) records that on an iPhone 12 (iOS 26.7.2) nearly every
  screen's layout is broken in the release build, so no card could be added and no lesson run; not diagnosed.
  Kind: handoff
  Source: `tasks/archive/ios-port.md`, question 5
  Deferred because: the human fixes the layouts later and wanted the build proven first.

- Handoff: run the rest of the device checks on the iPhone once the layouts work.
  Evidence: at `1c484138`, only install and cold start ran on the iPhone (`apps/mobile/README.md` §Findings).
  Lessons and swipe feel, the local network prompt and an AI chat over http on the release build, joining a sync
  space and staying in it after a force-quit and relaunch, a background run triggered from Xcode's debugger
  (`com.expo.modules.backgroundtask.processing`), and the README's full list (§Device checks) have not run.
  The CoreGraphics NaN warning the simulator logged while adding a deck and running a lesson is not diagnosed.
  At `d5a8fdc4b`, `phone-host-leftover-fixes` added the check for deleting the app and installing it again.
  No iOS build has compiled `clear` in `apps/mobile/modules/koloda-secrets/ios/KeychainVault.swift`, and no device has
  run it on either platform.
  `docs/decisions/MOBILE-HOST.md` (§Why) says sync is not checked on iOS.
  Kind: handoff
  Source: `tasks/archive/ios-port.md`, question 5
  Deferred because: the broken layouts blocked them on the iPhone.

- Handoff: give the Settings list's rows icons, as the More list's rows have.
  Evidence: at `6a8b6bc4`, `apps/mobile/src/components/settings-list.tsx` draws Interface, Learning, AI, and Sync as
  text alone, and desktop has no icons for these sections in `libs/ui/src/lib/icons/` to bring over.
  The More list's rows show desktop's Presets and Templates icons, which `bun run gen:tab-icons` writes as native
  images (`tools/generate-tab-icons.ts`).
  Kind: handoff
  Source: `tasks/archive/ios-port.md`
  Deferred because: the icons have to be drawn first, and desktop's settings would want them too.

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
  At `59aa2d89`, `media-audit-fixes` changed the card list check to a symbol per media kind, and the phone gained the
  card media sweep and alt text for card media in assistant replies; none has run.
  It also needs a fresh native build: the façade lost `attachment_file`, and card files load through
  `get_attachment_file`.
  At `31187e90`, `mobile-rust-host-commands-audit` registered the secret vault at boot instead of at sync's start,
  and made the sync event pump log failed events and engine errors; no check covers Settings → AI and the assistant
  before sync has started, or a sync error in the device log.
  At `9833cbd1`, `algorithms-audit-fixes` made a preset editor save of changed weights recompute card memory and
  offer "Reschedule due dates", and changed that check; it has not run.
  It also needs a fresh native build: the façade's `update_algorithm` now recomputes memory.
  At `ca6916bf`, `algorithm-switch-memory` made a deck save that changes the preset, a preset delete with a successor,
  and sync pointer repair recompute card memory; no device check covers them, and they need a fresh native build.
  Kind: handoff
  Source: `tasks/archive/mobile-app.md`
  Deferred because: the human runs every device check once the planned mobile features have shipped
  (`tasks/archive/mobile-lesson-parity.md`, question 4).
- Handoff: run the phone checks for card images read from the media folder, after a fresh native build.
  Evidence: at `388b3fbd`, no device ran in `card-images-in-files`; the UniFFI façade's `attachment_file` changed.
  At `59aa2d89`, `media-audit-fixes` dropped that export: the phone reads the path through `get_attachment_file`.
  Unchecked: a lesson stepping through several cards with large images, without memory trouble (open question 3);
  images synced from the desktop, small and over 5 MiB, arriving under the image download setting and showing.
  Kind: handoff
  Source: `tasks/archive/card-images-in-files.md`
  Deferred because: the human chose to land before running the checks.

- Handoff: check on a real phone that typing in a long assistant chat stays smooth while a reply streams.
  Evidence: at `c24e1cb4`, `assistant-chat.tsx` memoizes each turn, and a Jest test counts that a finished reply does
  not render again; no device measured it.
  Unchecked: in a conversation with many long replies, typing while a reply streams keeps up.
  Kind: handoff
  Source: `tasks/archive/assistant-chat-fixes.md`, question 1
  Deferred because: the emulator does not show a phone's frame rate, and the human landed without reporting this check.

- Handoff: run the phone check for a conversation title cut inside an emoji.
  Evidence: at `0e4eb1ed`, no app ran in `unsaved-data-fixes`; unit tests cover the wire format and the cut.
  Unchecked: a first message of 253 letters, an emoji, and more text brings no save error, and the conversation is there
  after a restart.
  Kind: handoff
  Source: `tasks/archive/unsaved-data-fixes.md`, items 5 and 6
  Deferred because: the human landed without reporting this check.

- Handoff: build the Android app and check a library that a phone-to-phone transfer brought to a new phone.
  Evidence: at `e698f5c5`, no test in `sync-stuck-fixes` runs `KeystoreVault.kt`, whose `get` now reads a value that it
  cannot decrypt as missing; the tests of the Rust side use a vault that lost its values.
  Unchecked, on a new Android phone set up from the old one: the app opens with its cards; Settings → Sync says that the
  phone can no longer sign in; the phone leaves the space and joins it again, and keeps its cards and reviews; the AI
  profiles are listed without a key; the old phone goes on syncing.
  Kind: handoff
  Source: `tasks/archive/sync-stuck-fixes.md`, item 5
  Deferred because: it needs two real phones, and the human landed without reporting this check.

- Handoff: run the phone checks for the interface settings fixes.
  Evidence: at `bac1d616`, only unit tests with stand-ins for the native pickers ran in `settings-fixes`.
  Unchecked: after the assistant sets times to show seconds, Settings → Interface shows `HH:mm:ss` selected, and picking
  24-hour removes it; with Motion Off, the template editor's rows still jump and a graded card still leaves at once.
  Kind: handoff
  Source: `tasks/archive/settings-fixes.md`, items 1 and 6
  Deferred because: the human landed without reporting these checks.

- Handoff: run the phone checks for the AI provider fixes.
  Evidence: at `6e2b5f19`, only unit tests with stand-ins for the file system and the façade ran in
  `ai-providers-fixes`.
  Unchecked: with a chat open on an OpenAI-compatible profile, changing the profile's model IDs shows the new ones in
  the chat's model picker; attaching an `.avif` file over 5 MB shows the format error, not the size error.
  Kind: handoff
  Source: `tasks/archive/ai-providers-fixes.md`, items 1 and 2
  Deferred because: the human landed without reporting these checks.

- Handoff: run the phone and web checks for the shared Russian terms and the phone's spoken labels.
  Evidence: at `4a9cf3282`, no phone build ran in `i18n-ci-e2e-fixes`; component tests cover the spoken labels, in
  English only.
  Unchecked, in Russian: on the phone, a studied card's row says "Срок: <date>", and its page shows "Срок", "Ошибки",
  and "Изменена"; a new conversation is called "Новый диалог"; with TalkBack, a lesson button reads its type and count,
  as in "Изучение, 5 карточек", and a suggestion after `@` in the prompt reads its title, then its kind; on web, the
  cards table's column is named "Изменена".
  Kind: handoff
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, items 1 and 3
  Deferred because: the human landed without reporting these checks.

## apps/web

- Handoff: reload the demo's pages after the next deploy, and read the setup's list of differences.
  Evidence: at `989bf52c`, `.github/workflows/web-github-pages.yml` copies `index.html` to `404.html`; no suite covers
  the copy, since `vite preview` has a fallback of its own.
  Unchecked: on the live demo, reloading `/koloda/dashboard` and a deck page reopens the same page; on a blank browser
  profile, the Media and Optimization rows read well in English and Russian.
  Kind: handoff
  Source: `tasks/archive/web-design-system-fixes.md`, items 1 and 3
  Deferred because: only the human starts a deploy, and the human landed without reporting the setup check.

## crates/koloda

- Handoff: give an entry synced in before a template's new layout the card of that layout.
  Evidence: at `03d35f5e`, `crates/koloda/src/repo/templates.rs:309` and `libs/db-sqlite/src/lib/templates.ts:120`
  create a new layout's cards only for the entries the saving replica holds when it saves;
  `docs/specs/TEMPLATES.md:112` states the gap.
  Kind: handoff
  Source: `tasks/archive/card-variants.md`
  Deferred because: closing it needs a rule for which replica creates the missing cards, so no two create the same one.

- Risk, Later: nothing outside one device's code keeps an entry to one card per layout.
  Evidence: at `50bf9a57`, `create_cards` in `crates/koloda/src/repo/entries.rs` skips only a layout whose card this
  device already holds, the schema has no unique index on the entry and layout, and `insert_card` in
  `crates/koloda/src/repo/sync/apply.rs` does not check for one.
  Two devices that each make the same layout show something of an entry before they sync give it two cards of that
  layout, with separate schedules. Unconfirmed: it needs a two-device sync test.
  Kind: needs-decision
  Source: `tasks/archive/templates-entries-fixes.md`, finding KOL-3
  Deferred because: it needs a sync rule, a change to PROTOCOL.md, and a repair for spaces that already hold two cards;
  the rule would also close the entry above.

- Handoff: check that the learning day follows the device's time zone on Android and iOS.
  Evidence: at `ac6d759b`, `current_learning_day_range` in `crates/koloda/src/domain/learning_day.rs` takes the zone
  from `chrono::Local`; no test or device check shows that it resolves the device zone on either phone OS.
  Unchecked: with the phone in a zone far from UTC, cards due before the day start show in today's lesson and the
  statistics day matches the device clock.
  Kind: handoff
  Source: `tasks/archive/host-desync-fixes.md`, Scope (Out)
  Deferred because: the audit could not check it, and it is not a finding.

- Improvement, Later: releasing held writes looks through all later outbox rows for every pending one.
  Evidence: at `3b921c92`, `requeue` in `crates/koloda/src/repo/sync/outbox.rs:609` finds the last row of each commit
  that way, so its cost grows with the square of the unsent rows. Not measured.
  Kind: skipped
  Source: `tasks/archive/sync-data-loss-fixes.md`, finding REPO-19
  Deferred because: it matters only with thousands of unsent rows, and it loses no data.

- Handoff: clean up unused card files again on a device that left its space while still downloading it.
  Evidence: at `f9e9a09c`, `sweep_attachments` in `crates/koloda/src/repo/attachments.rs:169` removes nothing while
  `sync_state.is_bootstrapping` is set, and `detach` in `crates/koloda/src/repo/sync/mod.rs:366` leaves it set.
  Such a device keeps every unused file until it joins a space again and finishes that download, though
  `docs/specs/MEDIA.md` (§Cleanup) holds the cleanup back only while a download is under way.
  Read from the code, not reproduced.
  Kind: handoff
  Source: `tasks/archive/lost-progress-fixes.md`, item 9
  Deferred because: it costs only disk space, and a device that joins the same space again uses the files.

- Risk, Later: an app that is killed while it removes an AI profile leaves that profile's secrets on the device.
  Evidence: at `d5a8fdc4b`, `remove_ai_profile` in `crates/koloda/src/repo/ai.rs:381-383` drops the profile from the
  settings first and deletes its API key and header values second, on every host.
  The order is deliberate, as the comment above it says. Read from the code, not reproduced.
  Kind: skipped
  Source: `tasks/archive/phone-host-leftover-fixes.md`, finding HOST-3
  Deferred because: listing the vault's keys at every start would cover it on the phone, but a mistake there would
  delete a key or a sync token in use.

## crates/koloda-server

- Handoff: make the header-deadline tests in `listen_tests` pass on macOS.
  Evidence: at `505ed2b9`, `a_connection_that_sends_nothing_closes_at_the_header_deadline`
  (`crates/koloda-server/tests/server/listen_tests.rs:51`, "closed at the deadline: Elapsed(())") and
  `a_header_sent_in_pieces_still_meets_the_deadline` (line 67) failed one or both at random in three reruns on macOS;
  both pass in CI on Linux.
  Kind: handoff
  Source: `tasks/archive/ios-port.md`
  Deferred because: the iOS port does not touch `koloda-server`, and the human treats the failures as known.

## crates/koloda-sync

- Handoff: send the deletes made since a backup when the restored space is full.
  Evidence: reproduced at `e698f5c5`. A device deletes a card, the operator restores a backup from before that, and the
  space is over its quota. `top_up` in `crates/koloda-sync/src/push.rs:34` then adds no heal batch, so the delete waits
  until the space has room, whether the old server had confirmed it or its reply was lost.
  `docs/specs/SYNC.md` (§When Sync Stops) says that deletions still upload to a full space, which frees room.
  Kind: handoff
  Source: `tasks/archive/sync-stuck-fixes.md`, item 3
  Deferred because: it loses nothing, and the deletes go out once the operator raises the quota.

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

- Improvement, Later: two fields with one title get the same proposed text, even when the model sent each by its id.
  Evidence: at `05b4ade6`, `shapeProposedCardFields` in `libs/ai/src/lib/assistant-tools.ts:1178` stores the text by
  title.
  Kind: skipped
  Source: `tasks/archive/assistant-writes-fixes.md`, finding ASST-5
  Deferred because: the user sees the text before adding, and `get_deck_cards` gives cards by title too, so the model
  cannot tell such fields apart anyway.

## libs/app-react

- Handoff: add a permanent entry for replaying the intro lesson.
  Evidence: at `0f9d1241`, `docs/specs/ONBOARDING.md` (§Offering the Intro) says there is no way to replay it once
  skipped or completed.
  Kind: handoff
  Source: `tasks/archive/onboarding.md`, question 3
  Deferred because: the human chose not to ship a replay entry yet.

## libs/assistant-react

- Handoff: run the web and phone checks for the assistant tools fixes.
  Evidence: at `2842fde5`, no app ran in `assistant-tools-fixes`; unit tests cover the tool results and the web refresh.
  Unchecked: Undo of a default preset change, once the old preset is deleted, shows an error and stays; the assistant
  gives a parent deck's total with its subdecks; a tool row says "N entries"; deleting the only entry with a tag, on web
  and on the phone, takes the tag off the list at once; on the phone, a scheme change and its Undo show at once.
  Kind: handoff
  Source: `tasks/archive/assistant-tools-fixes.md`, items 1, 2, 4, 5, and 8
  Deferred because: the human landed without reporting these checks.

- Handoff: run the web checks for the assistant chat fixes.
  Evidence: at `c24e1cb4`, no web app ran in `assistant-chat-fixes`; unit tests cover the first two.
  Unchecked: with a reasoning level picked in chat A and another model in chat B, a send in A gives a new chat A's model
  and level; a new prompt after a revert replaces the hidden messages; typing in a long chat stays smooth while a reply
  streams.
  Kind: handoff
  Source: `tasks/archive/assistant-chat-fixes.md`, items 3, 4, and 8
  Deferred because: the human landed without reporting these checks.

- Handoff: run the desktop and phone checks for the assistant writes fixes.
  Evidence: at `05b4ade6`, neither app ran in `assistant-writes-fixes`.
  Each host wires the new settings write on its own, in `apps/electron/src/ai-ipc.ts:120`,
  `apps/electron-react/src/app/queries.ts:72`, `apps/mobile/src/host/ai-runtime.ts:66`, and
  `apps/mobile/src/host/queries.ts:241`.
  Unchecked on each: after "Set new cards per day to 30 and start my day at 04:00", Settings → Learning shows both, and
  Undo on that chat row brings both old values back; on a deck whose template has a field titled `constructor`, proposed
  cards show and can be added.
  Kind: handoff
  Source: `tasks/archive/assistant-writes-fixes.md`, items 1, 2, and 6
  Deferred because: the human chose to land before running the checks.

- Handoff: refresh the deck list when a conversation is deleted while its run is creating a deck.
  Evidence: reproduced at `05b4ade6` with a throwaway test.
  `libs/assistant-react/src/lib/persistence/conversation-write-adapter.ts:145` stops the run and then removes the
  conversation, and `libs/assistant/src/lib/conversation-runtime.ts:100` reports no end for a stopped run that the store
  no longer holds.
  So `notifyUnfinishedAddDeck` does not run, and the new deck can be missing from the list for up to a minute.
  Kind: handoff
  Source: `tasks/archive/assistant-writes-fixes.md`
  Deferred because: it is older than the task, takes a delete while a deck is being written, and loses nothing.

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

## libs/srs

- Handoff: leave the days after today out of the longest streak.
  Evidence: at `79b589ba`, `getStreaks` (`libs/srs/src/lib/statistics-views.ts:270`) walks every date for the longest
  streak, while the current one ends today. With reviews on four days in a row, the last of them tomorrow, the longest
  is 4 and the current one 3. Such a review syncs from a device whose clock runs ahead.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`
  Deferred because: the review found it; it is older than the task, and STAT-3 covered the retention figures only.

- Handoff: keep the present moment inside its learning day when the hour that the clock skips ends at midnight.
  Evidence: at `79b589ba`, `getLearningDayRangeAt` (`libs/srs/src/lib/reviews.ts:70`) moves a skipped start forward, so
  23:30 on 27 March 2027 in `America/Nuuk` becomes 00:30 on the next date. From 00:00 to 00:30 today's window is then
  00:30 to 23:30, and today's totals and daily limits miss that half hour.
  Of all time zones over two years, with starts 30 minutes apart, only `America/Nuuk` and `America/Scoresbysund` showed
  it, each with a start of 23:30. By reading, `crates/koloda/src/domain/learning_day.rs` does the same.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`
  Deferred because: it is older than the task, and takes a start between 23:01 and 23:59 in Greenland on one day a year.

## libs/srs-react

- Product decision, Later: the template editors offer "Type" for a markdown field, which then acts as reveal.
  Evidence: at `50bf9a57`, every layout row offers all three operations whatever the field's type
  (`libs/srs-react/src/lib/templates/template-layout.tsx`, `apps/mobile/src/components/template-editor.tsx`), so a user
  who turns a typed field into markdown loses the typing box in lessons with no word why.
  Kind: skipped
  Source: `tasks/archive/templates-entries-fixes.md`, finding TPL-7
  Deferred because: the human deferred it. The idea is a short note under the row, on every host; refusing the choice
  would change the shared rule cases and reject stored templates.

- Handoff: run the web, desktop, and phone checks for the template and preset editor fixes.
  Evidence: at `50bf9a57`, no app ran in `templates-entries-fixes`; component tests cover the refresh, the row names,
  and the failed reads. The e2e specs find the row buttons by the start of their names, which did not change.
  Unchecked: on web and on the phone, saving a new layout on a template with entries shows its cards in the counts at
  once; a screen reader reads the row names well in Russian; on the phone, the default template still says why Delete
  is off; the `template-reorder`, `template-edit`, `template-clone`, `template-lock`, and `template-reset` specs pass
  in `apps/web-e2e` and `apps/electron-e2e`.
  Kind: handoff
  Source: `tasks/archive/templates-entries-fixes.md`, items 1, 3, and 4
  Deferred because: the human landed without reporting these checks.

- Handoff: run the web checks for the hotkeys fixes, and the desktop lesson keyboard step.
  Evidence: at `f895c4c4`, component tests cover the first five; the web `lesson-controls.spec.ts` passed, and its twin
  in `apps/electron-e2e` was only typechecked.
  Unchecked: with a tag typed and no space, `Ctrl+E` in the add dialog and `Ctrl+S` in card details save it; `Alt+C`
  closes the tag suggestions, then the dialog; with Close popover on `Q`, "q" types in a select's search; `Ctrl+E`
  submits a typed answer in a card preview; the desktop `lesson-controls.spec.ts` passes.
  Kind: handoff
  Source: `tasks/archive/hotkeys-fixes.md`, items 1 to 4 and 6
  Deferred because: the human landed without reporting these checks.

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
  retention, maximum interval, or weights and reschedules on Save. Unchecked on web: the editor never offers it.
  At `9833cbd1`, `algorithms-audit-fixes` made a desktop save of changed weights recompute card memory and turned the
  option on each time it reappears; the `algorithm-edit` and `algorithm-optimize` desktop specs passed, but no one
  checked a weights save on reviewed cards, the option after Try again, or that the web keeps card memory.
  At `ca6916bf`, `algorithm-switch-memory` made a desktop deck save that changes the preset, and a preset delete with
  a successor, recompute the moved cards' memory; no app ran, so neither is checked, nor that the web keeps it.
  At `f9e9a09c`, `lost-progress-fixes` gave a reschedule a minimum of one day and made a move to a preset with the same
  weights change no card; the desktop app did not run there either.
  Kind: handoff
  Source: `tasks/archive/reschedule-on-apply.md`
  Deferred because: the human chose to land before running the checks.

- Handoff: run the web check for pasting an untyped card file.
  Evidence: at `59aa2d89`, no app ran in `media-audit-fixes`; `handlePaste` in `card-content-text-area.tsx` now
  sniffs untyped files.
  Unchecked: a PNG copied from a file manager under a name with no extension pastes as an image; an untyped file
  that is not card media pastes nothing and shows no error.
  Kind: handoff
  Source: `tasks/archive/media-audit-fixes.md`
  Deferred because: the human chose to land before running the checks.

- Handoff: run the web, desktop, and phone checks for nested decks.
  Evidence: at `24941ef7`, no app ran in `nested-decks`.
  Unchecked: adding a subdeck takes the parent's preset and template; dragging onto a deck, onto the top-level area,
  and onto the deck's own subdeck; the lessons overview's subtree counts and shared collapsing; the statistics and
  Cards tab subdeck choices; a move syncing to another device once the space is at decks schema 2; the phone's subtree
  delete confirmation and Lessons tab counts.
  Kind: handoff
  Source: `tasks/archive/nested-decks.md`
  Deferred because: the human chose to land before running the checks.

- Handoff: skip a card that was graded or reset elsewhere before an open lesson shows it.
  Evidence: at `f9e9a09c`, a lesson grades the cards it loaded at Start
  (`libs/srs-react/src/lib/lessons/use-lesson-session-core.ts`), so the user can grade such a card for nothing: the save
  is refused and shows as failed. The same happens to a card whose grade from the lesson before was still waiting to be
  saved at Start.
  Kind: handoff
  Source: `tasks/archive/lost-progress-fixes.md`, question 2
  Deferred because: the refused save already keeps the newer progress, and skipping the card needs a new query on all
  three hosts.

- Handoff: run the web, desktop, and phone checks for the lost progress fixes.
  Evidence: at `d681be97`, the web specs `lesson-controls`, `lesson-grades`, and `learn-ahead` passed; none presses Back.
  Neither the desktop app nor the phone ran in `lost-progress-fixes`.
  Unchecked on web and desktop: Back on a card asks and the page stays, "Continue studying" keeps the card, and
  "End session" closes only the lesson; Back on the init screen leaves, and no lesson is open on return; "Again" after
  two minutes on a card is due one minute after the grade. On desktop, closing the window mid-lesson brings no prompt.
  Unchecked with a desktop and a phone in one space: a card of the desktop's open lesson is graded on the phone, both
  sync, and its grade on the desktop then shows as failed, and both keep the phone's due date.
  Unchecked on the phone: a call that interrupts a drag past the swipe distance leaves the card ungraded.
  Kind: handoff
  Source: `tasks/archive/lost-progress-fixes.md`, items 1, 3, 5, and 7
  Deferred because: the human landed without reporting these checks.

- Handoff: inflect the unit in the Russian line that says when the next card comes due.
  Evidence: at `79b589ba`, `libs/srs-react/src/lib/lessons/lessons.tsx:54` formats the distance without its preposition,
  so Russian reads «Следующая карточка через 1 минута.» `lesson-completion.tsx`, in the same folder, holds the fix:
  `addSuffix`, with the preposition out of the catalogs.
  Kind: handoff
  Source: `tasks/archive/statistics-onboarding-fixes.md`
  Deferred because: the review found it; it is older than the task and outside its scope.

## Repository

- Handoff: tell the user why a save of changed weights can take a while on a large collection.
  Evidence: at `9833cbd1`, `update_algorithm` (`crates/koloda/src/repo/algorithms.rs`) replays every review of the
  preset's cards inside the save; the desktop editor (`libs/srs-react/src/lib/algorithms/algorithm.tsx`) and the
  phone's (`apps/mobile/src/components/preset-editor.tsx`) only stay submitting until it ends.
  At `ca6916bf`, `algorithm-switch-memory` added the same replay to a deck save that changes the preset and to a
  preset delete with a successor (`update_deck`, `delete_algorithm`).
  Kind: handoff
  Source: `tasks/archive/algorithms-audit-fixes.md`, question 3
  Deferred because: the human accepted the cost, as apply has it, and left telling the user for later.

- Handoff: check the first runs of the nightly job `sync-histories` on GitHub.
  Evidence: at `ad460bb7`, the job's scripts ran only on a developer machine. Start the Nightly workflow by hand once:
  the job's summary names the seeds and says "started by hand". On a later night with no change to sync code, and not a
  Sunday, it says that it skipped, and since which commit.
  Kind: handoff
  Source: `tasks/archive/sync-random-histories.md`, item 6
  Deferred because: the task branch stays off GitHub until it lands.

- Handoff: read the CI wait and the time of the `rust` job from the first task branches after `faster-ci` landed.
  Evidence: at `1ceb9797`, run 52089022281 took 161 s from push to `checks`; at `3a21d191`, run 52087353784 took 206 s
  on slower runners. The goal is under 180 s with warm caches, and the median before was 6.8 minutes.
  On a branch that changes only TypeScript, `cargo test` now compiles both addons' tests, about 20 s by estimate.
  Nx's cache used to skip them in 2.4 s (run 51094216786).
  Kind: handoff
  Source: `tasks/archive/faster-ci.md`, question 6
  Deferred because: the human wants these numbers from real runs, which read the caches of `main`.

- Handoff: check the first nightly run after `faster-ci` landed.
  Evidence: at `1ceb9797`, the changed `.github/workflows/nightly.yml` had not run.
  Its `rust` job should restore the Cargo and `ubrn-` caches of `main`.
  It should compile `libsqlite3-sys` again, since it does not set the `LIBSQLITE3_FLAGS` of `ci.yml`.
  `sync-histories` should restore the same Cargo cache and pass without Bun.
  Kind: handoff
  Source: `tasks/archive/faster-ci.md`, question 6
  Deferred because: the human wants it read from a scheduled run, not from one started on the branch.

- Improvement, Later: no lint rule finds a user-visible string that is outside the message catalogs.
  Evidence: at `4a9cf3282`, `.oxlintrc.json` has no Lingui rule, and `check:i18n` sees only text that goes through
  Lingui.
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding I18N-4
  Deferred because: the audit left it as a separate decision.

- Improvement, Later: the names of missing profile fields are joined with a comma in code, not by `Intl.ListFormat`.
  Evidence: at `4a9cf3282`, `libs/ai-react/src/lib/ai-chat-missing-secrets.tsx:13` and
  `apps/mobile/src/components/assistant-chat.tsx:205`.
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding I18N-5
  Deferred because: a comma is right in both languages, and nobody has checked that the phone's engine has it.

- Risk, Later: twelve fixed sleeps in the e2e suites stand in for save timers.
  Evidence: at `4a9cf3282`, six `waitForTimeout` calls each in `apps/web-e2e/src` and `apps/electron-e2e/src`, in
  `assistant-conversations.spec.ts`, `assistant-cards.spec.ts`, and `assistant-chat.spec.ts`.
  Ten wait 1.5 s for a save that comes at most 1 s after a change, and two wait 2.5 s for a retry.
  Kind: skipped
  Source: `tasks/archive/i18n-ci-e2e-fixes.md`, finding GCE-10
  Deferred because: the margin is at least 0.5 s, and triage found no record of a failure.
  If one starts to fail at random, the fix is an attribute on the conversation row that says whether its changes are
  saved.

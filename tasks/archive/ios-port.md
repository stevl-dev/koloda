# Port the mobile app to iOS

Status: done
Guides: agents/TASKS.md, agents/IMPLEMENTATION-PLAN.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/DECISIONS.md, agents/MARKDOWN.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/specs/AI-PROVIDERS.md, docs/specs/SYNC.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md
Flow: local

## Intent

The mobile app builds, installs, and runs on an iPhone and on the iOS simulator, with the same features as on Android.
Today it targets Android only.

Today, at `main` `49115551`:

- `apps/mobile/app.json` lists `android` as the only platform, and every Nx target in `apps/mobile/project.json`
  and `apps/mobile/native/project.json` builds or bundles for Android.
- `apps/mobile/native/ubrn.config.yaml` has no `ios` section, and `koloda-mobile` builds `lib` and `cdylib` only;
  uniffi-bindgen-react-native links a static library on iOS.
- The `bindings` target reads `target/debug/libkoloda_mobile.so`, which a macOS build does not write.
- The secret vault `apps/mobile/modules/koloda-secrets` is Kotlin over the Android Keystore;
  its `expo-module.config.json` lists `android` only.
  `src/host/start-sync.ts:25` and `src/host/background-sync.ts:24` register it only on Android,
  so sync refuses to start on iOS.
- `src/lesson/use-leave-confirmation.ts` calls React Native's `DialogManagerAndroid`, which iOS does not have.
- `plugins/with-tab-icons.js` and `plugins/with-cleartext-traffic.js` change only the Android project.
- Background sync is an `expo-background-task` task, which needs BGTaskScheduler set up on iOS.
- Android backup is off, so a restore cannot clone the device's sync identity (`apps/mobile/README.md`).
  On iOS, `koloda.db` and `preferences.json` sit in `Paths.document`, which iCloud backs up by default.
- `docs/decisions/MOBILE-HOST.md` (§Why) says iOS is not checked at all, and a failure there reopens the ruling.

Done when:

- `nx` targets build `koloda-mobile` for iOS, build the app for the simulator and for an iPhone, and run it;
- the app runs on the simulator and on the user's iPhone, and async calls cross UniFFI there;
- the vault keeps secrets in the iOS Keychain, so sync joins and its token survives a relaunch;
- leaving a lesson asks first on iOS;
- the tab bar shows desktop's icons on iOS;
- the app reaches a sync server and an AI server on the local network in a release build;
- background sync is registered on iOS;
- the library and the vault stay out of iCloud backups and device-to-device transfer;
- the device checks in `apps/mobile/README.md` (§Device checks) have run on the iPhone, with findings recorded;
- `apps/mobile/README.md` and `docs/decisions/MOBILE-HOST.md` describe the iOS build and what was checked.

Provenance: the `tasks/DEFERRED.md` handoff under `apps/mobile` sourced from `tasks/archive/mobile-spike.md`,
question 10, read at `main` `49115551`.
The Archive commit removes it.

## Scope

In:

- Building `koloda-mobile` and its React Native module for `aarch64-apple-ios` and `aarch64-apple-ios-sim`.
- The iOS app config, the Nx targets for iOS, and the iOS JS bundle in the push gate.
- A Swift Keychain vault in `modules/koloda-secrets`.
- The leave-lesson dialog, the tab icons, plain http on the local network, background sync, and backup on iOS.
- Device checks on the user's iPhone and the simulator, and the docs.

Out:

- TestFlight, App Store signing, and distribution.
- An iOS CI workflow.
- iPad layouts and Intel simulators (`x86_64-apple-ios`).
- The Android device checks `tasks/DEFERRED.md` already lists.
- `koloda-server`'s header-deadline tests in `listen_tests`, which fail on macOS and pass in CI on Linux:
  `a_connection_that_sends_nothing_closes_at_the_header_deadline` (`closed at the deadline: Elapsed(())`,
  `crates/koloda-server/tests/server/listen_tests.rs:51`) and `a_header_sent_in_pieces_still_meets_the_deadline`
  (line 67).
  At self-review, three reruns failed one or both of them at random.
  The human treats it as known; the Archive commit adds it to `tasks/DEFERRED.md`.
- `apps/mobile/src/cards/card-markdown.test.tsx` (`shows the alt text of a card image that fails to decode`), which
  failed once inside `check:ts` at item 7 ("Unable to find an element with text: a broken cat", with an act warning
  from `CardImage`) and passed on two reruns.
  The Archive commit adds it to `tasks/DEFERRED.md` as a flake.
- Fixing the screen layouts that break on an iPhone 12 (iOS 26.7.2) in the release build (question 5).
- The rest of the iOS device checks: lessons and swipe feel on the iPhone, the local network prompt and an AI chat over
  http, joining a sync space and staying in it after a relaunch, a background run, and the README's full list
  (question 5).
  The Archive commit adds both to `tasks/DEFERRED.md` as handoffs.

## Open questions

- [x] 1. Is there an iPhone for the device checks? — Yes; the checks run on it and on the simulator.
- [x] 2. Do the iOS tabs use SF Symbols or desktop's icons? — Desktop's icons, as on Android.
- [x] 3. Flow? — `local`.
- [x] 4. Are TestFlight, signing, and an iOS CI workflow out of scope? — Yes.
- [x] 5. At item 9, nearly every screen's layout broke on the iPhone 12, so no card could be added; do the layouts and
  the remaining iOS checks stay in this task? — No; the human fixes the layouts later and wanted the build proven.
  Item 9 records what ran.

## Plan

- [x] 1. Build `koloda-mobile` and its React Native module for iOS
  Goal: `nx run @koloda/mobile-native:build-ios` builds `koloda-mobile` for `aarch64-apple-ios` and
  `aarch64-apple-ios-sim`, packs them into an xcframework, and generates the module's iOS sources and the Swift
  bindings (`bunx ubrn build ios --native-bindings --config ubrn.config.yaml`, then
  `generate jsi turbo-module` as `build-android` does).
  Add `staticlib` to `koloda-mobile`'s `crate-type`, since ubrn links a static library on iOS;
  rewrite the `[lib]` WHY comment and the one in `ubrn.config.yaml` to say which platform links which.
  Add an `ios` section to `ubrn.config.yaml` with the two targets.
  Add `build-ios-release` beside it, as for Android.
  Make `bindings` read the library with the build machine's extension (`.so` on Linux, `.dylib` on macOS),
  so it runs on both.
  Check the Swift bindings hold both `koloda_mobile` and `koloda_mobile_vault`, and that the generated podspec
  compiles them (`ios/**/*.swift`); the vault's Swift implementation needs `SecretVault` from them.
  Constraints: `native/ios`, `native/cpp`, and the podspec stay generated and uncommitted (`native/.gitignore`).
  `native/src` must not change on a macOS run of `bindings`.
  Desktop and Android builds keep working.
  Done when: `build-ios` succeeds on macOS; `build-android` still lists the same steps; `bun run check:push` passes.
  Commit: Build koloda-mobile and its React Native module for iOS
  Depends on: none

- [x] 2. Build and run the app on iOS
  Goal: the app builds for the iOS simulator and for an iPhone, and opens to the Lessons tab.
  In `app.json`, add `ios` to `platforms` and an `ios` block with `bundleIdentifier` `com.koloda.app`.
  In `project.json`, make `prebuild` take a platform, and add `ios` (`expo run:ios`, simulator or `--device`),
  `build-ios` (compile the debug app for the simulator, start nothing), and `ios-release`
  (Release configuration on a connected iPhone, for the cold-start and frame-rate checks).
  The iOS targets depend on `@koloda/mobile-native:build-ios` as the Android ones do on `build-android`.
  Make `bundle` export both platforms, so `bun run check:push` catches a module Metro cannot resolve on iOS.
  Ignore the generated `ios/` in `apps/mobile/.gitignore`.
  The vault, the dialog, the icons, and background sync are later items; until then sync refuses to start on iOS.
  README: Platform setup gains a macOS section (Xcode, CocoaPods, Node, the two Rust targets, signing in Xcode for an
  iPhone); Running lists the new targets; drop "It targets Android only for now".
  Constraints: no change to Android behavior.
  Done when: `build-ios` succeeds; `bun run check:push` passes; with the human's approval, on the simulator
  the app opens, a deck is added, and a lesson grades a card (async calls cross UniFFI on iOS).
  Commit: Build and run the mobile app on iOS
  Depends on: 1

- [x] 3. Keep secrets in the iOS Keychain
  Goal: `modules/koloda-secrets` gains an iOS side: a Swift `KeychainVault` implementing `SecretVault` from the
  Swift bindings, over generic-password items under one service, readable after first unlock on this device only
  (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`), so background sync can read while locked and no item
  leaves the device through a backup or transfer.
  Errors map to `VaultError.App` with the code `secret-store`, as the Kotlin vault does.
  The module's Swift `register` mirrors Kotlin's; its podspec depends on the `@koloda/mobile-native` pod.
  `expo-module.config.json` lists the Apple platform.
  Drop the `Platform.OS === "android"` guards in `src/host/start-sync.ts` and `src/host/background-sync.ts`.
  Update the vault's doc comment in `src-rust/vault/src/lib.rs` if it no longer matches, and the README paragraph.
  Constraints: no secret crosses into JS (`docs/decisions/MOBILE-HOST.md`); JS still never loads the vault component.
  Done when: `build-ios` succeeds; `bun run check:push` passes; with the human's approval, on the simulator an AI
  profile's key survives a force-quit and relaunch (the vault holds AI keys too).
  Joining a sync space and staying in it after a relaunch moved to item 9: it needs a server and a second device.
  Commit: Keep the phone's secrets in the iOS Keychain
  Depends on: 1, 2

- [x] 4. Confirm leaving a lesson on iOS
  Goal: `src/lesson/use-leave-confirmation.ts` keeps `DialogManagerAndroid` on Android and shows an alert with the
  same two buttons on iOS through `Alert.alert`, "End" destructive and "Continue" as cancel.
  If the iOS alert shows an empty block for the missing title, give it the title the strings already hold, or say
  so as an open question.
  Rewrite the WORKAROUND comment so it no longer says the module exists on Android only, like the app.
  Constraints: one guard on removal still covers back, the gesture, and the header.
  Done when: Jest passes; with the human's approval, on the simulator a swipe back from a lesson asks first,
  Continue stays, and End leaves.
  Commit: Ask before leaving a lesson on iOS
  Depends on: 2

- [x] 5. Show desktop's icons in the iOS tab bar
  Goal: `bun run gen:tab-icons` also writes each tab icon as an SVG imageset (template rendering, vector data
  preserved) under `assets/tab-icons-ios/`, from the same desktop icons.
  `plugins/with-tab-icons.js` copies them into the iOS project's asset catalog on prebuild, as it does the
  drawables for Android.
  Each `NativeTabs.Trigger.Icon` in `src/app/(tabs)/_layout.tsx` names both its `drawable` and its `xcasset`.
  The workspace-deps test that fails on stale drawables covers the imagesets too.
  Constraints: desktop's icons in `libs/ui/src/lib/icons/` stay the only source.
  Done when: `bun run check:push` passes; with the human's approval, on the simulator each tab shows its icon,
  tinted when selected, in light and dark mode.
  Commit: Show desktop's icons in the iOS tab bar
  Depends on: 2

- [x] 6. Reach servers on the local network from iOS
  Goal: release builds can use plain http to the local network on iOS, as `plugins/with-cleartext-traffic.js` lets
  them on Android, and the app asks for local network access with a usage description.
  Read the installed `isPlainHttpToPublicHost` and the sync https rule, then pick the ATS setting:
  `NSAllowsLocalNetworking` if it covers every address they allow; otherwise `NSAllowsArbitraryLoads`, with the
  same WHY as Android's.
  Add `NSLocalNetworkUsageDescription` in English and Russian through the app config.
  Update the README paragraph and `docs/specs/AI-PROVIDERS.md` (§Mobile App) where it names Android.
  Constraints: keep the app's own http checks.
  Done when: `bun run check:push` passes; the prebuilt `Info.plist` holds the ATS rule and the usage description.
  A release build on the iPhone asking for local network access and chatting with an AI server there over http
  moved to item 9, which runs the release build; sync takes http only to this phone, so it has no local http check.
  Commit: Reach sync and AI servers on the local network from iOS
  Depends on: 2

- [x] 7. Run background sync on iOS
  Goal: the background sync task is registered with BGTaskScheduler on iOS.
  Read the installed `expo-background-task` and its config plugin, and add what it leaves out of `Info.plist`
  (the `processing` background mode, the permitted task identifier).
  Rewrite the comments in `src/host/background-sync.ts` that name WorkManager so they hold on both platforms.
  Constraints: one task definition for both platforms.
  Done when: `bun run check:push` passes; the prebuilt `Info.plist` lists the `processing` mode and Expo's task
  identifier.
  A background run on the iPhone moved to item 9: simulators never run background tasks.
  Commit: Run background sync on iOS
  Depends on: 3

- [x] 8. Keep the library out of iCloud backups
  Goal: on iOS, `koloda.db`, its WAL files, `preferences.json`, and the stored media beside the database are
  excluded from iCloud backup and device transfer, matching Android's `allowBackup: false` and its reason.
  Exclude them with `isExcludedFromBackup` from Swift, in an app-delegate subscriber of a local Expo module
  (`modules/koloda-backup`) that marks the Documents directory at every launch, before JS opens the database.
  README: the backup paragraph covers both platforms.
  Constraints: no move of the database file, so no migration.
  Done when: `bun run check:push` passes; with the human's approval, on the simulator the files carry the exclusion.
  Commit: Keep the phone's library out of iCloud backups
  Depends on: 2

- [x] 9. Record the iOS device checks
  Goal: the human runs the device checks in `apps/mobile/README.md` (§Device checks) on the iPhone, with the
  release build for cold start and frame rate.
  Record what passes and fails under §Findings, mark which checks are Android-only, and update
  `docs/decisions/MOBILE-HOST.md` (§Why) with what the verdict now rests on.
  Include joining a sync space and staying in it after a force-quit and relaunch, which item 3 left to this item.
  Include, on the release build, the local network prompt and an AI chat over http to a server on the local
  network, which item 6 left to this item.
  Include a background run on the iPhone, triggered from Xcode's debugger
  (`_simulateLaunchForTaskWithIdentifier` with `com.expo.modules.backgroundtask.processing`), which item 7 left here.
  Also record what sets off the CoreGraphics warning the simulator logged at item 2, while the human added a deck and
  ran a lesson: "passed an invalid numeric value (NaN, or not-a-number) to CoreGraphics API".
  The Learned-today bars are not the source (`getLearnedTodayProgress` never returns NaN).
  Constraints: a check that fails is recorded, not fixed here, unless the human asks.
  Done when: the findings name the iPhone, the iOS version, and the commit.
  Narrowed by question 5: the findings record the simulator checks of items 2 to 8 and the iPhone's install, cold
  start, and broken layouts; the checks that could not run are handed off.
  Commit: Record the iOS device checks
  Depends on: 2, 3, 4, 5, 6, 7, 8

## Outcome

Shipped all nine Plan items.
`koloda-mobile` and its React Native module build for iOS, and Nx targets build and run the app on the simulator and
on an iPhone; the push gate bundles iOS too.
The vault keeps secrets in the iOS Keychain, readable after first unlock and on this device only.
Leaving a lesson asks first through an iOS alert, and the tab bar shows desktop's icons.
Release builds allow plain http to the local network through `NSAllowsLocalNetworking`, and ask for local network
access in English and Russian.
Background sync registers with BGTaskScheduler, and the library is excluded from iCloud backup and device transfer.
On the simulator, async calls cross UniFFI, a lesson grades a card, an AI key survives a relaunch, the icons and the
leave alert look right, and the Documents directory carries the backup exclusion.
On an iPhone 12 (iOS 26.7.2), the release build installs and starts instantly, but nearly every screen's layout is
broken, so the rest of the device checks did not run (question 5).
`tasks/DEFERRED.md` records the layouts and the unrun checks as handoffs.

`bun run check:push` on the tip passed its TS track.
Its Rust track failed only in `koloda-server`'s two header-deadline tests, which fail at random on macOS and pass in
CI on Linux; `tasks/DEFERRED.md` records them, and the `card-markdown` flake.

Spec: docs/specs/AI-PROVIDERS.md, docs/specs/SYNC.md
Review: not run — self-review only, none
Change rounds: 0

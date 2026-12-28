# @koloda/mobile

The mobile app: React Native on Expo, with the UI drawn by native views, on the stack
`docs/decisions/MOBILE-HOST.md` rules.
It studies decks and joins a sync space; the specs name what it leaves out.
Role: product (see `docs/decisions/APP-ROLES.md`).

## Where it sits

The app runs as an Expo development build on the New Architecture and Hermes, not in Expo Go.
Routes live in `src/app` (Expo Router): a native stack over native tabs.
It shares the TypeScript domain libraries with the other apps; Metro resolves them from source.
Data lives in `koloda`, in-process: `src-rust` (crate `koloda-mobile`) is a thin UniFFI façade over it,
and `native` (`@koloda/mobile-native`) is the React Native module uniffi-bindgen-react-native generates for it.
The façade's data calls are one export, `dispatch`, which runs a data command of `crates/koloda-host`
(`docs/decisions/HOST-COMMANDS.md`); `command` in `src/host/facade.ts` types it over the generated `HostCommands`.
`src/host` turns the façade's JSON payloads into the TS domain types and its errors into `AppError`.
`src/cards` renders card markdown as native views from the `marked` tokens the desktop parses.
Card images, audio, and video load from their stored files beside the database, by the path `get_attachment_file` gives.
`koloda-mobile` also runs the sync host desktop runs (`koloda_host::sync`), with its own event queue;
`src/host/start-sync.ts` starts it once the database is seeded.
The engine reads secrets from a vault the host registers first: `modules/koloda-secrets`, a local Expo module in
Kotlin over the Android Keystore and in Swift over the iOS Keychain.
It calls Rust through the Kotlin or Swift bindings, so sync tokens never reach JS.
AI keys live in the same vault; JS reads them only to send a provider request (`docs/decisions/MOBILE-HOST.md`).
The assistant runs on the shared engine from `@koloda/assistant-react/engine`, mounted above every screen
(`src/components/assistant-hosts.tsx`); going to the background stops and saves its runs.
Its tools run in-process over the façade, bound in `src/host/ai-runtime.ts`.
The vault is a UniFFI component of its own, `src-rust/vault` (crate `koloda-mobile-vault`), linked into the same
library; the JS bindings leave it out, and `src-rust/vault/src/lib.rs` says why.
JS takes the engine's events by calling `syncEvents` again and again, not through a callback;
`src-rust/src/sync.rs` (`EventQueue`) says why.
FSRS optimization runs the optimizer host desktop runs (`koloda_host::optimizer`) on a thread of its own;
JS reads a run's progress every 250 ms (`src/host/optimizer.ts`) for the same reason.
Background sync is a WorkManager task on Android and a BGTaskScheduler processing task on iOS
(`src/host/background-sync.ts`) that runs a bounded `syncTick`.
The `expo-background-task` config plugin declares the iOS task in `Info.plist`; iOS simulators never run it.
The bundle's entry, `index.ts`, defines it before the router loads, since a background run mounts no screen.
It runs on Android and iOS.

### Does NOT own (prevent scope creep)

- Domain rules and validation — `@koloda/srs`, `@koloda/app`, and `crates/koloda`;
  `src/host` only maps payloads and errors.
- Query keys, lesson state, settings, and the assistant engine — `@koloda/core-react`, `@koloda/srs-react`,
  `@koloda/settings-react`, and `@koloda/assistant-react/engine`.
- Data and its persistence — `crates/koloda`, through the data commands of `crates/koloda-host`.
- The sync engine and the optimizer — `koloda_host::sync` and `koloda_host::optimizer`, which `src-rust` runs.
- Secrets at rest — the platform vault in `modules/koloda-secrets`; JS holds an AI key only for one request.

## Platform setup

### Android

An Android build machine installs:

- JDK 17;
- the Android command-line tools, unpacked to `$ANDROID_HOME/cmdline-tools/latest`,
  with `ANDROID_HOME` pointing at the SDK (`~/Android/Sdk` on Linux);
  export it in the shell that runs the Nx targets, or Gradle stops with "SDK location not found";
- the SDK packages, through the tools' `android` command
  (`sdkmanager` is deprecated, and the licenses need no separate step):

  ```sh
  android sdk install platforms/android-37.0 build-tools/37.0.0 ndk/27.1.12297006 \
    platform-tools emulator system-images/android-36/google_apis/x86_64
  ```

- the Rust targets `aarch64-linux-android` (phones) and `x86_64-linux-android` (the emulator on an x86-64 machine),
  through `rustup target add`;
- `cargo-ndk`, through `cargo install cargo-ndk`; it finds the NDK under `ANDROID_HOME`.

The Rust targets stay out of `rust-toolchain.toml`, so machines that build only the desktop app do not download them.

The emulator needs hardware acceleration: `/dev/kvm` must exist and be writable by the user.
Load the `kvm_amd` or `kvm_intel` module and join the `kvm` group if it does not.
Create a device once:

```sh
avdmanager create avd -n koloda -k "system-images;android-36;google_apis;x86_64" -d pixel_7
```

`avdmanager` writes devices under `~/.config/.android/avd`, while the emulator reads `~/.android/avd`,
so set `ANDROID_AVD_HOME=$HOME/.config/.android/avd` before starting it with `emulator -avd koloda`.

The Expo prebuild writes the Gradle project into `android/`, which is generated and not committed.

Android backup is off (`android.allowBackup` in `app.json`).
A restore onto another phone would bring back `koloda.db` with the old phone's device identity, so two phones would sync
as one device, and the vault's encrypted preferences without the Keystore key that decrypts them.
A library moves to a new phone by joining its sync space.
Some phones copy an app's data to a new phone all the same when they set it up from the old one.
The vault then reads each secret as missing (`KeystoreVault.kt`), so the new phone sends nothing under the old one's
identity: sync stops and asks the user to leave the space and join it again, and AI profiles are listed without a key.

Release builds allow plain http (`plugins/with-cleartext-traffic.js`), so an AI server on the local network works.
Android cannot allow it for private addresses only, so the app keeps it there itself.
iOS allows it to IP addresses, unqualified names, `.local`, and `localhost`, and asks the user for local network
access the first time the app reaches a device there, with the reason in `locales/<language>/info-plist.json`.
An AI base URL may use http only to this phone or a private network (`docs/specs/AI-PROVIDERS.md` §Mobile App).
Sync takes http only to this phone (`docs/specs/SYNC.md` §Servers).

### iOS

An iOS build machine is a Mac with:

- Xcode, with an iOS simulator runtime, selected as the developer directory
  (`sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`);
  the Command Line Tools alone have no iOS SDK, and installing Homebrew can switch to them;
- CocoaPods, Node 24, and Bun;
  Node 26's own `localStorage` global hides jsdom's, so the lib tests fail under it;
- the Rust targets `aarch64-apple-ios` (phones) and `aarch64-apple-ios-sim` (the simulator on Apple silicon),
  through `rustup target add`.

To install on an iPhone, sign in to an Apple account in Xcode (Settings → Accounts); a free account can sign builds
for your own phone, and the phone trusts its developer under Settings → General → VPN & Device Management.
Signing needs Apple's WWDR G3 intermediate certificate in the login keychain (`AppleWWDRCAG3.cer` from Apple's
certificate authority page) and a development certificate Xcode's automatic signing creates when the project opens.
If `codesign` fails with "errSecInternalComponent", delete that certificate and its key and let Xcode create another;
if it asks for the password at every framework, run
`security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db`.
The Expo prebuild writes the Xcode project into `ios/`, which is generated and not committed.

iOS backup leaves the library out, for the same reason as Android's: `modules/koloda-backup` marks the app's Documents
directory, which holds `koloda.db`, its media, and `preferences.json`, as excluded at every launch.
The vault's Keychain items are kept on this device only, so no backup or transfer carries them.
iOS keeps them when the app is deleted, so a start with a blank database empties the vault (`src/host/setup.ts`).

## Running

- `nx run @koloda/mobile:start` — the Metro dev server.
- `nx run @koloda/mobile:android` — builds the debug app and installs it on a running emulator or phone.
- `nx run @koloda/mobile:build-android` — compiles the debug app only; it starts no device or emulator.
  Both first build `koloda-mobile` for each Android target and regenerate its module
  (`nx run @koloda/mobile-native:build-android`).
- `nx run @koloda/mobile:build-android-release` — compiles the release app, with `koloda-mobile` built in Cargo's
  release profile and the JS bundled into the APK, for the cold-start and frame-rate checks.
  It builds only the ABIs `ubrn.config.yaml` lists; the app could not load `koloda-mobile` on any other.
  Gradle signs it with the debug key, so it installs over a debug build and keeps the app's data:
  `adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
- `nx run @koloda/mobile:ios` — builds the debug app and runs it on a simulator or a connected iPhone
  (`-- --device` to pick one).
- `nx run @koloda/mobile:build-ios` — compiles the debug app for the simulator only; it starts no simulator.
  It builds `arm64` alone; Intel simulators are not supported.
- `nx run @koloda/mobile:ios-release` — builds the release app with the JS bundled into it and installs it on a
  connected iPhone, for the cold-start and frame-rate checks.
- `nx run @koloda/mobile-native:build-ios` and `build-ios-release` — build `koloda-mobile` for an iPhone and the
  simulator, pack it into an xcframework, and generate the module's iOS sources.
  The iOS app targets run them first.
  They move the vault's Swift bindings from `native/ios/swift` into `modules/koloda-secrets/ios/generated` and delete
  the rest: Swift in the `MobileNative` pod makes CocoaPods build it as a Clang module, which fails on the C++ JSI
  headers the pod also exports, and JS needs only the C++ bindings.
  The xcframework keeps the bindings' C headers and module maps, which the vault's pod imports.
  They build for iOS 16.4, the oldest Expo's modules support (`ExpoModulesCore.podspec`); Rust's default, 10.0,
  lacks symbols the C dependencies use.
- `nx run @koloda/mobile-native:bindings` — regenerates the TS bindings from a desktop build of `koloda-mobile`;
  run it and commit `native/src` after changing the façade's API.
  `bun run check:mobile-bindings`, in `bun run check:push` and CI, fails until then.
  It generates them for `koloda_mobile` alone and deletes the vault's, so JS never loads the vault component.
  `build-android` runs it first instead of `ubrn`'s `--and-generate`, which would load every component.
- `nx run @koloda/mobile:test-rust` — the façade's Rust tests; `bun run check:push` runs them.
- `nx run @koloda/mobile:prebuild-android` and `prebuild-ios` — regenerate `android/` or `ios/` from the app config.
  `plugins/with-tab-icons.js` copies the drawables for the tab bar and the More list from `assets/tab-icons/` into
  `android/`, and their imagesets from `assets/tab-icons-ios/` into the iOS app's asset catalog.
- `bun run gen:tab-icons` — rewrites `assets/tab-icons/` and `assets/tab-icons-ios/` from desktop's icons in
  `libs/ui/src/lib/icons/`.
  Run it after editing one of those icons; `bun run check:workspace-deps` runs the test that fails until then.
- `nx run @koloda/mobile:test` — Jest unit tests; `bun run test:app-unit` runs them.
- `nx run @koloda/mobile:typecheck`
- `nx run @koloda/mobile:bundle` — bundles the JS for Android and iOS with `expo export`, as a release build does;
  `bun run check:push` and the nightly run run it.
  Debug builds load the JS from Metro, so a module Metro cannot resolve (`node:fs`, once) passes Jest and the type
  check and fails only here and in `bundle-check`.
- `nx run @koloda/mobile:bundle-check` — the same bundle without Hermes bytecode and minifying, which is much faster.
  CI runs it on every push that affects the phone, so a failure in those two steps shows up only in the nightly run.
- The CI workflow `Android` (`.github/workflows/android.yml`) builds the release APK for `arm64-v8a` with R8 on.
  It runs only by hand from GitHub (Actions → Android → Run workflow); pushes do not start it.
  It is not a required check, so `bun run land` does not wait for it.
  Its steps mirror `build-android-release` narrowed to one ABI; change them together.
  It fails when the build leaves tracked files changed.
  A change in `native/src` means the façade's API changed without `bindings` being rerun.
- `nx run @koloda/mobile:lingui-extract` and `nx run @koloda/mobile:lingui-compile` — the English and Russian catalogs.

After a change to the app, the standing list to run on each platform is `DEVICE-CHECKS.md`.

## Findings

What building and running the app showed:

- 2026-11-13, Android emulator (API 36, x86_64, debug build): the first six device checks pass, from booting to the
  sample deck surviving a relaunch.
  The checks after them have not run.
  The shared libs load under Hermes, async calls cross UniFFI, and the database survives a relaunch.
- Jest runs CommonJS, so ESM-only packages the shared libs import (`uuid`, `marked`, `immer`) go through Babel there
  (`jest.config.js`).
  Metro bundles them as they are.
- `koloda`, `koloda-sync`, and `koloda-mobile` cross-build for `arm64-v8a` and `x86_64` unchanged,
  including the sync crate's networking dependencies.
- uniffi-bindgen-react-native links a static library by default; `native/ubrn.config.yaml` links the shared library
  the crate builds anyway, through its shared-library setting.
- The generated module's `build.gradle` names a ProGuard file the generator writes only for native bindings,
  and AGP 9 fails without it; the native bindings the vault needs write it.
- The bindings generator implements callback interfaces in TypeScript, so a Kotlin vault needs its native Kotlin
  bindings too (`--native-bindings`), which load the library through JNA.
- The engine has no way to stop its runner; Android freezes a backgrounded app, and the host nudges it on return.
- Each Expo prebuild writes `react` and an empty `scripts` into `package.json`; both are kept, so builds leave the
  tree clean.
- Bun installs peer dependencies, so Reanimated and Worklets arrive through `expo-router`'s drawer dependency,
  and autolinking compiles them into the app.
- The debug APK is about 250 MB.
- `@koloda/core-react`'s barrel loads under Hermes, so the lesson reducer imports it as it is;
  no DOM-free subpath was needed there.
- The lesson reducer calls `structuredClone`, which TypeScript declares only in the DOM lib.
  Expo's runtime installs it on the device, so `src/globals.d.ts` declares it for the type check.
- Jest cannot run Reanimated's UI runtime: its JS build needs `react-native-web`.
  The lesson test swaps the swipe layer (`src/lesson/swipeable-card.tsx`) for a pass-through and grades with buttons.
- Expo locks an Android app to light mode unless the app config sets an interface style, which needs
  `expo-system-ui`; the app follows the system scheme with it.
- 2026-11-15, Android emulator (debug build): opening the Sync tab logged React Query's missing-`queryFn` error,
  because `SyncPanel` observed the start query with no `queryFn`.
  It now passes `queryFn: skipToken`, which disables the query without the warning; after a reload the tab shows the join form.
- 2026-11-15, Android emulator (debug build, fresh install): device checks 1–7 and 9 pass.
- 2026-11-15, Android emulator, dark mode: device check 8 fails. The card's text turns light, but the debug screen and its
  header stay light, so the text is nearly unreadable. Light mode is fine. Deferred to a later session (`tasks/DEFERRED.md`).
- 2026-11-15, Android emulator: device check 10 passes except swipe feedback. A swipe triggers its grade, but nothing shows
  which direction gives which grade (`src/lesson/swipeable-card.tsx:11–16`). Deferred as out of the spike's scope
  (`tasks/DEFERRED.md`). The grade buttons, transitions, and haptics work.
- 2026-11-15, Android emulator: device check 12 passes. The deck's counts (2 new, 4 learning, 0 review) are the same after a
  force-quit and relaunch.
- 2026-11-15, Android emulator: device check 20 passes. A wrong pairing code says so.
- 2026-11-15, Android emulator: device checks 16 and 17 pass. The phone reached the host's server through
  `adb reverse tcp:8080 tcp:8080` at `http://localhost:8080`. The desktop library arrived and its image shows in a lesson,
  and a grade on the phone reached desktop.
- 2026-11-15, Android emulator: after joining, the library did not arrive until the app was force-quit and relaunched.
  At that point the server had no open bootstrap lease for the space. Not diagnosed.
- 2026-11-15, Android emulator: the Sync tab's content started under the status bar, which covered the server address
  field. `src/app/(tabs)/sync.tsx` now wraps the tab in `SafeAreaView` with the top edge. The Lessons tab was not checked
  for the same overlap.
- 2026-11-15, Android emulator: device check 18 is not met for a card created on desktop. After the phone synced it
  (its hot cursor reached the server's head) and the app was foregrounded, the Lessons list still did not show the card.
  It showed after a force-quit and relaunch. Not diagnosed: `refreshKinds` maps `cards` to the lessons queries that the
  list reads, so the cause is probably in the event path. A grade made on desktop failed the same way: the phone's Lessons list did not change after the app was foregrounded.
  The server shows the phone's hot cursor at the head (24) and the reviews at 9, so the phone had the change.
- 2026-11-15, Android emulator: device check 19 passes. After a force-quit and relaunch, the phone is still in the space
  and in sync.
- 2026-11-15, Android emulator: device check 11 passes. The Good interval on a new card matches desktop.
- Device checks 13 and 14 (release-build cold start and frame rate on a phone) are untested: no Android phone was
  available. The handoff in `tasks/DEFERRED.md` covers them.
- 2026-11-26: the human gave a go verdict on the emulator results, with the phone's feel, frame rate, and cold start
  untested. `docs/decisions/MOBILE-HOST.md` records the ruling.
- 2026-11-25, Android emulator (debug build): the two sync findings of 2026-11-15 marked "Not diagnosed" had one cause.
  UniFFI keeps one process-wide vtable per callback interface.
  The TS and the Kotlin bindings each register one for every callback interface in the crate.
  The Kotlin bindings load with the vault, after JS, so every sync event went to Kotlin.
  Kotlin dropped each one: logcat showed `UniffiHandleMap.get: Invalid handle`.
  The sync listener callback is gone; JS now asks for events.
- 2026-11-25, Android emulator (debug build): device check 18 passes against a second device on a fresh server.
  A deck pushed while the app was in the background showed when it returned to the foreground, with no relaunch.
  A deck pushed while the app was open showed within seconds.
  After joining, the library showed without a relaunch.
- 2026-11-25, Android emulator (debug build): after a JS reload from the dev menu, sync stopped with an error.
  Changes stopped arriving. The cause is the same clash, on the vault.
  The TS bindings register their `SecretVault` vtable on every JS start (`uniffiEnsureInitialized`).
  The Kotlin bindings register theirs once per process, and Rust keeps the first vault, which holds a Kotlin handle.
  After a reload its calls reach JS, which cannot find the handle. A force-quit recovers.
  The vault is now a component JS never loads.
  Since then, five dev-menu reloads in a row each kept sync idle, and every deck pushed after them showed.
- 2026-11-29, read from the installed packages, not run on a device: the AI request path (`ai`,
  `@ai-sdk/provider-utils`, and the providers) needs `fetch` with a streamed body, `ReadableStream`,
  `TransformStream`, and `TextDecoderStream`.
  Expo 58 installs `expo/fetch` as the global `fetch` and installs `TextDecoderStream`.
  Its `node:` built-ins load only under Node, and `AbortSignal.any` and `AbortSignal.timeout` run only with a
  timeout, which the app never sets.
  `ai-sdk-ollama` calls `crypto.randomUUID()` for every streamed part, and Hermes has no `crypto`, so the AI runtime
  installs one that the façade's `newId` backs (`src/host/ai-runtime.ts`).
  Jest cannot evaluate the providers' dynamic `import()`, so the runtime's test stubs the client.
- 2026-11-25: a device on the current engine joined the 2026-11-15 spike space and held at hot seq 14 with
  `CorruptEnvelope` on its first pull.
  The space predates the V1 baseline reset in `b3a1c98e`, which made `scheduled_days` a float at schema 1.
  Its card payloads hold an integer there, so they do not decode; spaces from before the reset are to be wiped.
- 2026-12-01, Android emulator (API 36, x86_64, debug build at `73f5ff99`), with no desktop, sync server, or AI key:
  the checks a lone phone can run pass, except those below.
  They cover boot, the tabs, Settings → Interface and Learning, lessons with typed answers and markdown, a long card,
  leaving a lesson, the Decks tab, a deck's cards with search, filters, sort, selection, and the card view.
  They also cover the preset and template editors, Settings → AI's profile form and model allowlist, and the
  Assistant tab without a profile.
  OpenRouter's model list loads under Hermes.
  Not run: checks that need desktop, a server, or a working key; feel, haptics, and Motion; and the keyboard checks.
- 2026-12-01, Android emulator: every message with an ICU plural threw "undefined cannot be used as a constructor".
  Lingui builds an `Intl.PluralRules` for each plural, and Hermes has none.
  It crashed deleting a deck with cards and opening a preset that decks use.
  `src/plural-rules.ts` now installs English and Russian rules before anything formats a message;
  both screens then work, and a preset's decks move to the chosen successor.
- 2026-12-01, Android emulator: a swipe up never grades Easy on a revealed card that fits the screen.
  Left, down, and right grade, and so does a swipe up at the bottom of a long card.
  Not diagnosed. Revealing swaps Continue for the taller grade row, which shrinks the card, and `dragOwner` then
  seems to see content taller than the viewport, so the drag scrolls.
- 2026-12-01, Android emulator: the tab bar has labels and no icons, and Android shows only the selected tab's label
  when there are five, so the other four tabs are blank (`src/app/(tabs)/_layout.tsx`).
- 2026-12-01, Android emulator: the status bar's icons stay white, so they are unreadable on light screens.
  Nothing sets a status bar style.
- 2026-12-01, Android emulator: a template field's handle lifts the row and it follows the finger, but the next field
  does not make room and the drop keeps the order.
  The touches came from `adb shell input motionevent`, so a drag by hand is still to be checked.
- 2026-12-01, Android emulator, minor:
  the leave-lesson dialog shows an empty message area, since `Alert.alert` gets `undefined` for it;
  Settings → Learning shows a limits error below the fold, so Save seems to do nothing;
  choosing another provider in a new AI profile resets the typed title;
  Metro warns of a require cycle between `assistant-engine.ts` and `conversation-runtime.ts` in `@koloda/assistant`.
- Text typed through `adb shell input` makes Gboard treat it as a hardware keyboard and float a small toolbar, which
  does not resize the app, so the keyboard checks need typing on the screen's keyboard.
- 2026-12-03, Android emulator (API 36, x86_64, debug build), after the data calls moved onto `dispatch`: decks,
  cards, templates, presets, a lesson, interface settings, an AI profile and its models, and an assistant chat that
  ran a tool all work, and each one's deletion too; the joined decks and the saved conversation survive a relaunch.
  The assistant ran against the e2e suites' mock OpenAI-compatible provider, reached through `adb reverse`.
- An emulator that is killed (here by the kernel when memory ran out) boots from its last snapshot, with the app that
  was installed then: a new build installed before the kill is gone, and the old native module fails on the new JS
  bindings (`uniffiEnsureInitialized`: "undefined is not a function").
  Reinstall after the emulator restarts.
- 2026-12-04, Android emulator (API 36, x86_64, debug build), after `layouts` moved to `modify`: right after the
  Default template's editor opened, the first field dragged below the second, the next field made room, and the drop
  kept the new order; the field dragged back, and the first layout row dragged below the second.
  The touches came from `adb shell input motionevent`.
  Discard after the layout reorder put the rows back but swapped their selected operations on screen; the saved
  template was unchanged on reopening.
  The cause: each row is keyed by its field and its `form.Field`s by index, and a `form.Field` renamed in place keeps
  the value under its old name until the form changes again; field titles and types did the same.
  Each row's form fields are now keyed by position, and the same reorder and Discard then showed each row's saved
  operation.
- 2026-12-12, iOS simulator (iPhone 16 Pro, iOS 27.2, debug build): the app boots to the Lessons tab, a deck and
  its cards are added, and a lesson grades a card, so async calls cross UniFFI on iOS.
  An AI profile's key survives a force-quit and relaunch, so the Keychain vault stores and reads secrets.
  The tab bar shows desktop's icons, and swiping back from a lesson asks with the iOS alert.
  The app's Documents directory carries the backup exclusion after a launch.
  The debug build responds slowly; `koloda-mobile` is unoptimized there.
  While a deck was added and a lesson ran, CoreGraphics logged "passed an invalid numeric value (NaN, or
  not-a-number) to CoreGraphics API" several times; nothing looked wrong. Not diagnosed.
- 2026-12-13, iPhone 12 (iOS 26.7.2, release build at `98ae6d8c`): the app installs and opens; the cold start to the
  Lessons tab is instant.
  Nearly every screen's layout is broken on this phone, so no card could be added and no lesson run. Not diagnosed.
  The other device checks have not run on iOS.

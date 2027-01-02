# @koloda/mobile

The mobile app: React Native on Expo, with the UI drawn by native views, on the stack
`docs/decisions/MOBILE-HOST.md` rules.
It studies decks and joins a sync space; the specs name what it leaves out.
Role: product (see `docs/decisions/APP-ROLES.md`).

## Where it sits

The app runs as an Expo development build on the New Architecture and Hermes, not in Expo Go.
Routes live in `src/app` (Expo Router): a native stack over tabs, the system's on iPhone and the app's own on Android.
A component that differs on Android has an `.android.tsx` sibling, and the plain file is iPhone's.
The parts only Android draws are in `src/parts`, and their colors in `src/part-colors.ts`.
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
  `plugins/with-tab-icons.js` copies the drawables for the tab bar, the More list, and Android's own parts from
  `assets/tab-icons/` into `android/`, and the imagesets from `assets/tab-icons-ios/` into the iOS app's asset catalog.
  `plugins/with-keep-rules.js` adds the R8 keep rules that release builds need to `android/app/proguard-rules.pro`.
- `bun run gen:tab-icons` — rewrites `assets/tab-icons/` and `assets/tab-icons-ios/` from desktop's icons in
  `libs/ui/src/lib/icons/`.
  Run it after editing one of those icons; `bun run check:workspace-deps` runs the test that fails until then.
- `nx run @koloda/mobile:test` — Jest unit tests; `bun run test:app-unit` runs them.
  A suite named `*.android.test.tsx` runs as Android and loads the `.android.tsx` files; every other suite runs as iOS.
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

## Traps

What nothing in the code says, since JSON files hold no comments:

- `--native-bindings` in `native/project.json` must stay.
  The vault's Kotlin needs those bindings, and only they write the ProGuard file that the generated `build.gradle`
  names; AGP 9 fails without it.
- `react` and the empty `scripts` in `package.json` must stay.
  Every Expo prebuild writes them, so without them a build leaves the tree changed.
- `expo-system-ui` in `package.json` must stay, though nothing imports it.
  Without it Android stays in light mode whatever `userInterfaceStyle` in `app.json` says.
- An emulator that was killed boots from its last snapshot, with the app that was installed then.
  Reinstall the app, or an old native module meets new JS bindings and fails in `uniffiEnsureInitialized`.
- Text typed through `adb shell input` counts as a hardware keyboard, so the on-screen keyboard does not resize the app.
  Checks of what the keyboard covers need typing on that keyboard.

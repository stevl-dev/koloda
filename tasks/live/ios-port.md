# Port the mobile app to iOS

Status: draft
Guides: agents/TASKS.md, agents/IMPLEMENTATION-PLAN.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/VERIFY.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/DECISIONS.md, agents/MARKDOWN.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/specs/AI-PROVIDERS.md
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

## Open questions

- [x] 1. Is there an iPhone for the device checks? — Yes; the checks run on it and on the simulator.
- [x] 2. Do the iOS tabs use SF Symbols or desktop's icons? — Desktop's icons, as on Android.
- [x] 3. Flow? — `local`.
- [x] 4. Are TestFlight, signing, and an iOS CI workflow out of scope? — Yes.

## Plan

## Outcome

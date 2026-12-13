# Mobile Host

## Ruling

- The mobile app is React Native on Expo (New Architecture, Hermes), with its UI drawn by native views.
- `koloda` and `koloda-sync` run in-process, exported with UniFFI through a façade crate (`apps/mobile/src-rust`).
  uniffi-bindgen-react-native generates the JS bindings.
- The TypeScript domain libraries (`@koloda/srs`, `@koloda/app`, `@koloda/core-react`) are shared with the other
  apps, not reimplemented for mobile.
- Secrets are stored natively: a platform vault registers with Rust as its secret store.
- A secret reaches JS only when JS code is what uses it.
  AI keys and header values do, since the TS provider registry sends the request; JS reads them per request
  and never persists them, logs them, or puts them in error details.
- A secret only Rust uses, such as a sync token, never reaches JS.

## Why

The shared domain libraries and the in-process Rust core keep one scheduler, one markdown parser, and one sync engine,
which synced devices must agree on.
The verdict rests on the Android emulator: the stack builds, the shared libs load under Hermes, async calls cross
UniFFI, lessons grade with the desktop's intervals, and sync works both ways.
On iOS, the stack builds and runs on the simulator and on an iPhone, async calls cross UniFFI, lessons grade, and the
Keychain vault holds secrets; a release build starts instantly on an iPhone 12.
Swipe feel and frame rate are not yet checked on any phone, release-build cold start not on an Android phone, and
sync not on iOS.
A failure there reopens this ruling.
The vault keeps secrets encrypted at rest, not out of JS: JS, Kotlin, and Rust share one process and one app
sandbox, and nothing renders web content, so JS is not a weaker place than native code to hold a key in use.

## Applies when

- A change to `apps/mobile`, its façade crate, or `@koloda/mobile-native`.
- A change to a shared library or to `koloda` that mobile consumes, when it would need a mobile-only fork.
- Desktop-only or web-only changes do not need this file.

## Rejected designs

- No WebView shell (Tauri, Capacitor) — the desktop app already left Tauri because native WebViews were painful.
- No fully native UI (SwiftUI, Compose) — scheduling, the assistant, and markdown would each need a second
  implementation that synced devices must agree with.
- No AI provider requests in Rust or Kotlin to keep keys out of JS — each provider the TS registry already speaks
  would need a second implementation.
- No secret store in TypeScript (`expo-secure-store`) — the sync engine reads its tokens from Rust, so a JS store
  would pass them through JS with no JS reader.

# @koloda/native-host

What the JS side of every native host sends to its Rust core: the desktop renderer (over the Electron addon's NAPI)
and the mobile app (over `koloda-mobile`'s UniFFI).

## Where it sits

Consumed by `apps/electron-react`, `apps/mobile`, and, for its types, `@koloda/native-ipc`.
`apps/electron` takes its types, and the value `RENDERER_COMMANDS` through the deep import below.
Depends on `@koloda/app` and `@koloda/srs`.
The web app has no Rust core and does not use it.

## Architectural Map

- `src/lib/wire.ts` — `toWire`/`fromWire`: the JSON wire format both Rust façades take and return, and `Wire`, a
  value's type before `fromWire`.
- `src/lib/host-commands.ts` — the per-command name, argument, and result types over the generated `HostCommands`,
  and `RENDERER_COMMANDS`.
- Both are also deep imports, `@koloda/native-host/wire` and `@koloda/native-host/host-commands`, for Electron main,
  which must not load the root barrel's Lingui macros.
- `src/lib/starter.ts` — the starter content and the settings a blank database starts with, the same on every
  native host; `SyncStarter` and `SeedSettings` mirror the Rust payloads.
- `src/lib/sync-events.ts` — `SyncEvent` and `SyncKind`, the sync engine's events (mirrors Rust `EventWire`).
- `src/lib/base64.ts` — `bytesToBase64`/`base64ToBytes`: how attachment bytes cross both Rust façades' JSON.
- `src/generated/` — the data commands, generated from `crates/koloda-host` by ts-rs: `HostCommands` (each name to
  `{ args; result }`), `HOST_COMMANDS` (each name with its sync flag and exposure), and every type they reach.
  It also holds `OptimizationOutcome`, the result of the optimizer calls, which are not data commands.
  Nothing edits them by hand: `bun run gen:host-types` rewrites them, and `bun run check:host-types`, in the push
  gate, fails when they differ from Rust.
  A timestamp is a `Date`, as JS code holds it on either side of `toWire` and `fromWire`.
- `src/lib/generated-types.test.ts` — a typecheck test: each generated type and its Zod twin are assignable both
  ways, and every `Date` in a command result sits under a key `fromWire` revives.

### Does NOT own (prevent scope creep)

- Calling into Rust — the desktop bridge is `apps/electron-react/src/app/electron.ts`; the mobile façade is
  `apps/mobile/src/host/facade.ts`
- The desktop IPC contract — `@koloda/native-ipc`
- What a sync event refreshes — each host's `applySyncEvent`, since the phone shows card images from cache files
- Domain types — `@koloda/app`, `@koloda/srs`

## Read next

- `apps/electron/IPC.md` — the desktop wire conventions
- `apps/mobile/README.md` — the mobile host

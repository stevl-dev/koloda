# Share the sync host between desktop and the phone

Status: done
Guides: crates/koloda-host/README.md, docs/decisions/HOST-COMMANDS.md, agents/DECISIONS.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, crates/koloda-sync/README.md, agents/RUST.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: remote

## Intent

The sync host code that both native hosts run is written once, in `crates/koloda-host`, instead of being copied from
the desktop addon into the phone's façade.
Today `apps/mobile/src-rust/src/sync.rs` (662 lines) is a copy of `apps/electron/src-rust/src/sync.rs` (688 lines),
and `apps/mobile/src-rust/src/lib.rs` copies the desktop addon's database worker (`apps/mobile/README.md` §Copies).
At `c2aab950` the two `sync.rs` differ on 386 lines, most of them reordering; the real differences are few:

- where events go: desktop calls a napi `ThreadsafeFunction` (`JsSink`);
  the phone queues them as JSON for JS to take (`EventQueue`, `KolodaMobile::sync_events`);
- where the secret store comes from: desktop calls `koloda::app::secrets::get_secret_store()`;
  the phone passes its registered vault into `start` and `tick`;
- desktop alone creates a space (`create_space`, `CreateSpaceWire`);
- the phone alone runs bounded background ticks (`tick`, `TickedWire`, `BACKGROUND_BUDGET`, `is_tick_due`);
- `platform()` names desktop or phone platforms;
- comment wording.

The wire shapes (`StatusWire`, `StopWire`, `HoldWire`, `EventWire`, `DeviceWire`, the join, preview, and pairing
shapes), the `sync.*` error codes and `error_code`, `to_app_error`, and every other `SyncHost` call are the same.

Source: the `tasks/DEFERRED.md` handoff "share the sync host calls and the database worker the mobile façade copied
from the desktop addon", from `tasks/archive/mobile-app.md`, question 5.
`tasks/archive/typed-host-commands.md` kept the sync host calls out of `koloda_host::dispatch`:
they have a thread of their own, network waits, and pushed events.
This task does not put them into `dispatch`; it shares the `SyncHost` type both hosts already call.

Done when no sync host code and no worker code is copied between `apps/electron/src-rust` and
`apps/mobile/src-rust`, `apps/mobile/README.md` §Copies is gone, and desktop and the phone sync as before.

## Scope

In:

- `koloda_host::sync`: the wire shapes, the `sync.*` error codes, `to_app_error`, `platform()` for every target,
  and one `SyncHost` with every call either host makes, `create_space` and `tick` included.
  The host passes the secret store and the event sink in; `SyncHost` keeps no napi or UniFFI type.
- The desktop addon and the phone's façade call it and keep only their own sink (`JsSink`, `EventQueue`),
  their own secret store lookup, the phone's tick budget, and their binding glue.
- The worker both façades spawn (`Job`, `spawn_worker`) moves to `koloda-host`.
  Each host keeps its own `queue`, since it returns a napi promise on desktop and a Rust future on the phone.
- `docs/decisions/HOST-COMMANDS.md`: the ruling says the sync host lives in `koloda-host`, outside `dispatch`.
- `crates/koloda-host/README.md`: it links `koloda-sync` too, and maps the new modules.
- `apps/mobile/README.md` §Copies removed; `apps/electron/README.md` updated where it maps `sync.rs`.

Out:

- Putting the sync host calls into `dispatch` or `HostCommands` (decided in `typed-host-commands`).
- Generating TS types for the sync wire shapes; the TS sync types stay as they are.
- Any change to what crosses to JS: names, shapes, error codes, and event kinds stay byte-for-byte the same,
  so `apps/electron/IPC.md` does not change.
- The payload helpers (`from_wire`, `to_wire`, `to_value`): each converts to its own binding's types.
- Optimizer progress on the phone (its own `tasks/DEFERRED.md` handoff).

Decided at scheduling:

- The shared code lives in `koloda-host`, as `koloda_host::sync` (human, 2026-12-05), not in a new crate or
  `koloda-sync`.
- Flow `remote`: the Android workflow builds the façade on every push.

## Open questions

- [x] Does the phone's `SyncHost::start` take the sink on each call, as desktop's does, or does the shared type take
  it once at construction?
  Desktop only has its callback at `start`; the phone has its queue from `new`.
  The plan takes the sink at `start` and keeps the first one (`OnceLock`), as desktop does today,
  so the phone passes its queue on each `start`. — at `start`, as planned (approved with the plan).

## Plan

- [x] 1. Move the sync host into koloda-host and run desktop on it
  Goal: add `crates/koloda-host/src/sync.rs` (`koloda_host::sync`) from `apps/electron/src-rust/src/sync.rs`,
  and make the desktop addon use it.
  It holds the `sync_error_codes`, every wire shape and its `From` conversions, `error_code`, `to_app_error`,
  `join_mode_wire`, `is_in_space`, and `SyncHost`.
  `SyncHost::start(&self, starter, secrets: Arc<dyn SecretStore>, sink: Arc<dyn EventSink>)` replaces desktop's
  `start(starter, on_event)`: the engine and the sink are each set once (`OnceLock`), as today.
  `platform()` covers every target: Windows, macOS, iOS, Android, and Linux otherwise.
  `create_space` and its `CreateSpaceWire` move too.
  Fields the hosts read stay as they are (private fields with `Deserialize` work across crates; make a field `pub`
  only where a host reads it).
  The desktop addon keeps `JsSink` and passes `Arc::new(JsSink(on_event))` and `get_secret_store()?` to `start`;
  its `sync.rs` keeps only `JsSink` and whatever is napi-specific, or is removed if nothing is left.
  Move the tests in desktop's `sync.rs` that cover the moved code into `koloda_host::sync`'s unit tests.
  `koloda-host` gains `koloda-sync` and `koloda-sync-proto` as dependencies, and its Nx `test` target's inputs
  gain `crates/koloda-sync/**`.
  Update `docs/decisions/HOST-COMMANDS.md` (§Ruling: the sync host is shared in `koloda-host`, outside `dispatch`;
  §Applies when) and `crates/koloda-host/README.md` (§Where it sits, the map) in this commit.
  Constraints: no change to anything that crosses to JS (names, JSON shapes, error codes, event kinds).
  Do not touch the phone's façade in this item.
  `koloda-host`'s `ts` feature and its exporter keep compiling (`bun run check:host-types`).
  Done when: `nx run koloda-host:test` and `nx run @koloda/electron:test-rust` pass; `bun run check:push` passes;
  with the human's approval, the desktop sync e2e suite (`apps/electron-e2e/src/sync.spec.ts`) passes.
  Commit: Share the desktop sync host through koloda-host
  Depends on: none

- [x] 2. Run the phone's sync host on koloda-host
  Goal: delete the copy in `apps/mobile/src-rust/src/sync.rs` and make `KolodaMobile` call `koloda_host::sync`.
  The façade keeps `EventQueue` (and its two tests), `event_json` if `EventQueue` still needs it,
  `BACKGROUND_BUDGET`, and the binding glue.
  `tick` and `TickedWire` move into `koloda_host::sync` with the budget as an argument, and `is_tick_due` with
  its INVARIANT comment and its test; desktop does not call `tick`.
  `sync_start` and `sync_tick` pass the vault and the queue.
  Remove the `sync.rs` entry from `apps/mobile/README.md` §Copies.
  Regenerate the bindings (`nx run @koloda/mobile-native:bindings`) and commit `apps/mobile/native/src` only if
  they change; they should not, since `KolodaMobile`'s exported API stays the same.
  Constraints: no change to `KolodaMobile`'s exported methods or to the JSON they return.
  Done when: `nx run @koloda/mobile:test-rust` and `nx run koloda-host:test` pass; `bun run check:push` passes;
  the Android workflow passes on the pushed commit.
  Commit: Run the phone's sync host on koloda-host
  Depends on: 1

- [x] 3. Share the host worker through koloda-host
  Goal: move `Job` and `spawn_worker` from both façades' `lib.rs` into `koloda-host` (a `worker` module).
  `spawn_worker` returns `std::io::Result`; each host maps the error into its own (`napi::Error`, `MobileError`).
  Each host keeps its `queue`, which returns its binding's promise or future.
  Remove `apps/mobile/README.md` §Copies, which is then empty.
  Constraints: the worker threads keep their names and their one-job-at-a-time order.
  Done when: `nx run koloda-host:test`, `nx run @koloda/electron:test-rust`, and `nx run @koloda/mobile:test-rust`
  pass; `bun run check:push` passes; the Android workflow passes on the pushed commit.
  Commit: Share the host worker through koloda-host
  Depends on: 2

## Outcome

The sync host both native hosts run is written once, in `koloda_host::sync`: `SyncHost` with every call either makes
(`create_space` and `tick` included), its wire shapes, the `sync.*` error codes, and `platform()` for every target.
A host passes in its secret store and its event sink; desktop keeps only `JsSink` (napi) and the phone `EventQueue`
and `BACKGROUND_BUDGET`.
The worker both hosts queue calls on is `koloda_host::worker`; each host keeps its own `queue`.
Nothing that crosses to JS changed; the phone's bindings regenerate unchanged.
`docs/decisions/HOST-COMMANDS.md` rules the sync host into `koloda-host`, outside `dispatch`;
`apps/mobile/README.md` §Copies is gone.
Also: the `test-rust` targets of desktop and the phone gained `crates/koloda-host` as an input,
and `libs/app`'s error-parity test reads the codes from `crates/koloda-host/src/sync.rs`.

Checked: `bun run check:push` on every item, CI `checks` and the Android workflow on the tip,
and the desktop sync e2e spec (`apps/electron-e2e/src/sync.spec.ts`).
One push-gate run failed in the mobile Jest suite under load and passed on rerun.
The first e2e run failed before any sync code, with another server on port 3000; the rerun passed.
The phone's Sync device checks have not run; they stay in `tasks/DEFERRED.md`.

Spec: none — no user-visible behavior changed; the host boundary is below a spec's grain.
Review: blocking 1 (DECISIONS §Ruling over diary), nit 1
Change rounds: 0

# Typed host commands from one Rust definition

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/electron/IPC.md, libs/native-ipc/README.md, libs/native-host/README.md, crates/koloda/README.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/DECISIONS.md, agents/RUST.md, agents/DEPENDENCIES.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md, apps/electron-e2e/README.md, libs/e2e/README.md
Flow: local

## Intent

Each data command is defined once, in Rust, and both native hosts take it from there.
Today a command such as `updateTemplate` is written by hand in about ten places on desktop:
`libs/core-react/src/lib/queries.ts`, both hosts' `queries.ts`, `libs/native-ipc/src/index.ts`, `apps/electron/IPC.md`,
`apps/electron/src/data-ipc.ts`, `apps/electron/src/koloda-db.ts`, `apps/electron/src-rust/src/lib.rs`, and the repo.
The phone's façade (`apps/mobile/src-rust/src/lib.rs`) copies about 60 of the desktop addon's calls again.
Every addon method takes and returns `serde_json::Value`, so a TS contract entry that disagrees with Rust compiles and
fails only at run time; `ipc-typed-contract` found two such entries when it was built.

Done when:

- Adding a data command means one Rust definition plus its query wiring in TS; the forwarding layers between are
  generated or generic.
- The desktop addon and the phone's façade dispatch commands through one shared Rust crate; the façade's copies listed
  in `apps/mobile/README.md` (§Copies) are gone.
- A TS command type that disagrees with Rust fails typecheck, so CI `checks` catches it.
- Commands only main may call, such as reading AI secrets on desktop, cannot reach the renderer, and a test pins it.
- The desktop e2e suite and the phone's device checks for the changed calls pass.

Source: the `tasks/DEFERRED.md` needs-decision entry on the desktop command path (Repository), from
`tasks/archive/host-persistence-architecture.md`, finding F4, and the apps/mobile handoff to share the Rust host code
the façade copied (`tasks/archive/mobile-app.md`, question 5), both read at `1fd5e50e`.

## Scope

In:

- A shared Rust crate holding the command list: each command's name, argument and result types, read or write, and
  which hosts may expose it.
- Generated TS types for the command list, committed, with a check in the `rust` CI job that they are current.
- The desktop path: the addon's methods, `koloda-db.ts`, `data-ipc.ts`, the `DataIpc` data entries, and the renderer
  bridge, reduced to the generated types and one generic forwarder.
- The phone's path: the façade's database calls and its TS host layer, through the same crate.
- One argument convention for data commands.
- A typecheck test that the generated types and the Zod-inferred domain types web uses are assignable both ways.
- A decision file for the ruling, and updates to `apps/electron/IPC.md`, `libs/native-ipc/README.md`,
  `apps/electron/README.md`, and `apps/mobile/README.md`.
- An agent guide for adding a host command, routed from `agents/INDEX.md`.
- The Archive commit removes the two `tasks/DEFERRED.md` entries named under Intent.

Out:

- Web's host: `libs/db-sqlite` keeps its own repos, and the `Queries` interface in `libs/core-react` stays the surface
  both hosts implement.
- Generating Zod schemas, or any validator, from Rust (rejected in `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`).
- Window, lifecycle, and push channels (`WindowIpc`, `PushIpc`).
- The AI streaming commands, which run in main's TS, not in the addon.
- iOS.

## Open questions

- [x] Which option for the desktop command path: A, do nothing; B, unify on the TS side; or C, one typed dispatch in
  Rust with TS types generated from it? — C (human, 2026-12-03).
- [x] Desktop only, or both hosts? — both; a desktop-only C leaves the façade's copies.
- [x] Do the generated types replace the Zod-inferred domain types? — no.
  Zod stays the source for web; a typecheck test holds the two in step.
- [x] Which generator: `ts-rs`, `specta`, napi-rs's own type definitions, or a build script of our own? — `ts-rs`.
  At 2026-12-03 it is stable at 12.0.1 (crates.io), while `specta` 2 is a release candidate (`2.0.0-rc.28`) and
  napi-rs's definitions do not reach the phone.
  Item 1 proves it on the domain's serde attributes first; a failure there reopens this question.
- [x] Where do the derives live? — on the `crates/koloda` domain types, behind an optional `ts` feature, so the server
  and the sync crates do not compile the generator.
  Wrapper types would copy every struct.
- [x] On the phone, one generic UniFFI export or one per command? — one generic export, `dispatch(command, json)`.
  The phone passes JSON strings already, so it loses no typing.
- [x] Which argument convention? — the plain object; `{ params }` and `{ data }` carry nothing.
- [x] Do the sync host calls join here? — no, a later task.
  They have a thread of their own, network waits, and pushed events.
  The Archive commit records them as a handoff in `tasks/DEFERRED.md`.
- [x] Is per-host exposure a field on the command, or a list each host keeps? — a field on the command, so the rule sits
  beside it; each host has a test for it.
- [x] Item 2 found five result fields that the native hosts sent as `null` while web and the TS types leave them out:
  `notes` of `Deck`, `Algorithm`, and `Template`, `AIProfile.title`, and `LessonTemplateLayoutItem.field`.
  Widen the TS types, or make Rust leave them out? — Rust leaves an empty one out
  (`skip_serializing_if = "Option::is_none"`) and still accepts `null` or a missing key (human, 2026-12-03).
  Desktop and the phone now store an untitled AI profile in settings without `title`, as web does.

## Plan

- [x] 1. Generate TS types for the domain from Rust
  Goal: Add `ts-rs` 12 to `crates/koloda` as an optional dependency behind a new `ts` feature, pinned as neighboring
  entries are.
  Derive its `TS` trait, under `cfg_attr(feature = "ts", ...)`, on every domain type a data command takes or returns:
  the argument and result types of the repo functions the desktop addon's data methods call
  (`apps/electron/src-rust/src/lib.rs`), and the types they contain.
  Export them to `libs/native-host/src/generated/` and commit the output.
  Before relying on how `ts-rs` handles a serde attribute, read its installed source under `~/.cargo/registry/src`.
  The domain uses `rename_all`, `rename`, `default`, `skip_serializing_if`, `tag`, `rename_all_fields`, `untagged`,
  and 25 fields with `serialize_with` or `deserialize_with`; a field whose wire type the derive cannot see gets an
  explicit `#[ts(type = ...)]` with a `// WHY:` naming the serde function.
  The generated types are what JS code holds: a timestamp is a `Date` (`ts(type = "Date")`), since `toWire` sends any
  `Date` as epoch ms and `fromWire` revives the RFC 3339 string under `TIMESTAMP_FIELD_KEYS`.
  Add `bun run check:host-types`: it regenerates the files and fails when they differ from the committed ones.
  Run it from `check:rust-push`, so the CI `rust` job and `bun run check:push` both run it.
  Update `crates/koloda/README.md` (the feature) and `libs/native-host/README.md` (the generated folder, and that no
  one edits it by hand).
  Constraints: no change to any serde attribute or to the wire; the server and sync crates do not enable `ts`;
  nothing consumes the types yet.
  Done when: `bun run check:host-types` passes on a clean tree and fails after a field is renamed in Rust;
  `bun run check:rust-push` and `bun run typecheck` pass (forced: `npx tsc -b --force`).
  If `ts-rs` cannot express a serde attribute without an override per type, stop and report: question 1 reopens.
  Commit: Generate TS types for the domain from Rust
  Depends on: none

- [x] 2. Check the generated types against the Zod domain types
  Goal: In `libs/native-host`, add a typecheck test that, for each generated type, it and the Zod-inferred type of
  the same name in `@koloda/srs`, `@koloda/app`, `@koloda/ai`, or `@koloda/settings` are assignable both ways.
  A field that differs only in optionality gets a `ts(optional)` or similar attribute in Rust, not a wire change.
  Add a unit test that every `Date` field of a type a command returns is under a key in `TIMESTAMP_FIELD_KEYS`
  (`@koloda/app`); under any other key `fromWire` leaves the string, and the generated type would lie.
  Constraints: no product code change, except the five result fields the human chose to leave out when empty
  (§Open questions).
  A pair that disagrees is reported to the human before the commit, with both shapes; the fix is theirs to choose.
  Done when: the test is part of `bun run typecheck` and passes; it fails when a field is dropped on either side.
  Commit: Check the generated types against the Zod domain types
  Depends on: 1

- [x] 3. Add koloda-host with the data command list and dispatch
  Done: the exporter moved from `crates/koloda` to `crates/koloda-host`, since `HostCommands` reaches every argument
  and result type; it writes `HostCommandList.ts` (`HOST_COMMANDS`) beside them.
  For items 5 and 6: a command without an argument takes `null` (`()`), a unit result is `null`,
  `get_ai_profile_secrets` takes `{ id }` where the addon took a bare string, and attachment bytes are base64 both ways.
  Goal: Add the crate `crates/koloda-host`, a workspace member with its own Nx project.
  It lists every data command the desktop addon serves today (`apps/electron/IPC.md` §Data Commands, and
  `get_ai_profile_secrets`), each with its name (the repo function's, such as `update_template`), argument and result
  types, whether it tells the sync engine of a local change (product writes do; conversation, conversation image,
  AI profile, and attachment writes do not), and its exposure: `renderer`, or `main-only` for
  `get_ai_profile_secrets`.
  `dispatch(db, name, args: serde_json::Value)` runs a command and returns its result as JSON; an unknown name fails
  with an `AppError` code of its own.
  A `ts` feature exports the command map as `HostCommands` (name to `{ args; result }`) and a `HOST_COMMANDS` list of
  names with their flags into `libs/native-host/src/generated/`, which `check:host-types` covers.
  Add `docs/decisions/HOST-COMMANDS.md`: a data command is defined once in `koloda-host`, both native hosts dispatch
  through it, its TS types are generated, and Zod stays web's source.
  Add the crate's `README.md`, and `check:rust-push` runs its tests.
  Constraints: no host uses it yet; no change to `crates/koloda` beyond what dispatch needs.
  Done when: `cargo test -p koloda-host` covers a read and a write on an in-memory database, the unknown name, and the
  flags of `get_ai_profile_secrets`; `bun run check:push` passes.
  Commit: Add koloda-host with the data command list and dispatch
  Depends on: 1

- [x] 4. Pass desktop data command args as plain objects
  Done: committed after `bun run check:push`; the desktop e2e suite runs once after item 5 (human, 2026-12-03).
  Goal: Every data channel in `DataIpc` (`libs/native-ipc`) takes its argument as the plain object, not wrapped in
  `{ params }` or `{ data }`: change the contract, the handlers in `apps/electron/src/data-ipc.ts`, and the call sites
  in `apps/electron-react/src/app/queries.ts` and any other renderer caller.
  Update `apps/electron/IPC.md` (§Conventions).
  Constraints: TS only; no channel renamed; no Rust change; the AI, media, sync, optimizer, and window channels keep
  their shapes.
  Done when: `bun run check:push` passes; the desktop e2e suite passes (run with the human's approval).
  Commit: Pass desktop data command args as plain objects
  Depends on: none

- [x] 5. Dispatch desktop data commands through koloda-host
  Done: the desktop e2e suite passed but for two assistant revert tests that assert `toHaveValue` on the composer,
  a contenteditable since `adbebd67`; the next commit fixes them.
  Beyond the plan: `AIProfile.title` became an optional key in Zod (`optionalProfileTitleSchema`), as the notes
  schema is; conversation files got their own `ConversationAttachment` result in `koloda-host` for their wider MIME
  type; main imports `@koloda/native-host/host-commands`, since the root barrel loads Lingui macros; the NAPI mirror
  parity test stays beside the new channel test, for the sync and optimizer methods.
  Goal: The addon gets one NAPI method, `call(name, args)`, which runs `koloda_host::dispatch` on the database thread
  and notifies the sync engine when the command's flag says so; its per-command data methods go.
  `KolodaDb` (`apps/electron/src/koloda-db.ts`) gets `call<C>(name, args)` typed from `HostCommands`; main's own callers (the AI tool executor and file loader, media) use it.
  `data-ipc.ts` registers one handler per `renderer` command in `HOST_COMMANDS`, all through one forwarder;
  a `main-only` command gets no channel.
  `DataIpc`'s data entries derive from `HostCommands`, and the channel names become the command names
  (`cmd_update_template` becomes `update_template`); update the renderer's callers.
  Replace the regex method-name test (`apps/electron/src/koloda-db.test.ts`) with a test that every registered data
  channel is a `renderer` command and that `get_ai_profile_secrets` has no channel.
  Update `apps/electron/IPC.md` (§Data Commands points at the generated list), `libs/native-ipc/README.md`, and
  `apps/electron/README.md`.
  Constraints: sync, optimizer, and AI streaming keep their own methods and channels; no wire change beyond names.
  Done when: `bun run check:push` passes; the desktop e2e suite passes (run with the human's approval).
  Commit: Dispatch desktop data commands through koloda-host
  Depends on: 2, 3, 4

- [x] 6. Dispatch mobile data commands through koloda-host
  Done: `build-android`, the Metro bundle, and the device checks on the emulator pass (`apps/mobile/README.md`
  §Findings, 2026-12-03).
  Beyond the plan: the Jest fake façade keys a command's stub by its name in camelCase, so the screen tests kept
  their stubs; the `EditCard` save test reads the list when the save returns, since the refetch after it raced the
  assertion; the phone no longer sends `dueAt` to `get_lessons`.
  Goal: The façade (`apps/mobile/src-rust/src/lib.rs`) gets one UniFFI export, `dispatch(name, args)` over JSON
  strings, on the database worker, notifying sync by the command's flag; its copied data calls go.
  Regenerate the bindings as `apps/mobile/README.md` says.
  In `apps/mobile/src/host/`, a typed helper over `HostCommands` replaces the per-call façade methods
  in `queries.ts`, `ai-runtime.ts`, and `setup.ts`; the phone's JS reads AI secrets through it, as
  `docs/decisions/MOBILE-HOST.md` allows.
  Trim `apps/mobile/README.md` (§Copies) to what is still copied (the sync host), and update its device checks for
  the calls that changed.
  Add `agents/ADD-HOST-COMMAND.md` (define the command, regenerate, wire the query on both hosts, what each host
  exposes, the checks to run) and its row in `agents/INDEX.md`.
  Constraints: the sync host calls stay as they are; no screen changes.
  Done when: `bun run check:push` passes; `nx run @koloda/mobile:build-android` and a Metro bundle
  (`npx expo export --platform android`) succeed; the device checks for decks, cards, templates, presets, lessons,
  settings, AI profiles, and the assistant pass on the emulator (run with the human's approval).
  Commit: Dispatch mobile data commands through koloda-host
  Depends on: 2, 3

## Outcome

Each native host data command is defined once, in `crates/koloda-host`: name, argument and result types, sync flag,
and exposure (`docs/decisions/HOST-COMMANDS.md`).
`bun run gen:host-types` generates its TS types into `libs/native-host/src/generated/`; the push gate fails when they
drift, and a typecheck test holds them to the Zod types both ways.
The desktop addon has one data method, `call(name, args)`, and main registers one channel per `renderer` command;
the phone's façade has one UniFFI export, `dispatch(name, args)`, typed by `command` in `apps/mobile/src/host`.
About 54 per-command NAPI methods and 50 UniFFI exports are gone, with the hand-written `DataIpc` entries.
Five result fields the hosts sent as `null` are now left out, as web does (option A).
Also fixed: two desktop and two web e2e revert tests that asserted `toHaveValue` on the composer (`a1dd7793`).
`agents/ADD-HOST-COMMAND.md` says how to add a command.
Left for later: the sync host calls and the database worker stay copied (`tasks/DEFERRED.md`, apps/mobile).

Spec: none — no user-visible behavior changed; the host boundary is below a spec's grain.
Review: none
Change rounds: 0

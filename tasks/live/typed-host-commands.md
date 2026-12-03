# Typed host commands from one Rust definition

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, apps/electron/IPC.md, libs/native-ipc/README.md, apps/electron/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, agents/DECISIONS.md, agents/RUST.md, agents/DEPENDENCIES.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md, apps/electron-e2e/README.md, libs/e2e/README.md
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
- [ ] Which generator: `ts-rs`, `specta`, napi-rs's own type definitions, or a build script of our own? — open
- [ ] Where do the derives live: on the `crates/koloda` domain types, behind a feature, or on wrapper types in the
  shared crate? The first adds a dependency to the core crate. — open
- [ ] On the phone, one generic UniFFI export (`dispatch(command, json)`) or a generated export per command? — open
- [ ] Which argument convention: `{ params }` for reads and `{ data }` for writes, or the plain object? — open
- [ ] Do the sync host calls (`apps/electron/src-rust/src/sync.rs`, copied as `apps/mobile/src-rust/src/sync.rs`) join
  the command list here, or in a later task? — open
- [ ] Desktop keeps AI secrets out of the renderer; the phone gives them to JS by `docs/decisions/MOBILE-HOST.md`.
  Is per-host exposure a field on the command, or a list each host keeps? — open

## Plan

Shaped once the open questions above are answered.

## Outcome

# Host Commands

## Ruling

- A data command of the native hosts is defined once, in `crates/koloda-host`: its name (the repo function's),
  argument and result types, whether it tells the sync engine of a local change, and who may call it.
- Both native hosts run data commands through `koloda_host::dispatch`, over JSON: the desktop addon (NAPI) and the
  phone's façade (UniFFI).
  A host keeps its own code only for what is not a repo call: AI streaming and files on the device.
- The sync host calls are not data commands: they wait on the network, run on a thread of their own, and push events.
  Both hosts run the one `SyncHost` in `koloda_host::sync`, with its wire shapes and `sync.*` error codes.
  A host passes in its secret store and its event sink, and keeps only those and its binding glue.
- FSRS optimization runs are not data commands either: they train for seconds on a thread of their own.
  Both hosts run the one `OptimizerHost` in `koloda_host::optimizer`; a host reports progress its own way.
- The host notifies the sync engine after a command whose `notifies_sync` is true; `dispatch` does not.
- A `main-only` command never gets a desktop renderer channel; today those are `get_ai_profile_secrets`,
  `add_attachment_file`, which reads any file it is given by path, `get_attachment_file`, which names where a
  stored file is, and `add_attachment`, which stores the bytes main fetched for a link, since the renderer adds card
  files by path.
  The phone's JS may call it (`docs/decisions/MOBILE-HOST.md`).
- The TS types of the commands are generated from Rust into `libs/native-host/src/generated/`
  (`bun run gen:host-types`): `HostCommands` maps each name to `{ args; result }`, and `HOST_COMMANDS` lists the
  names with their flags.
  The push gate fails when the committed files differ from Rust.
- Zod stays the source of web's types.
  A typecheck test holds each generated type and its Zod twin in step, both ways.

## Why

A method per command in each host, and TS types written per call, are four copies of one command that drift apart.
One list keeps the sync flag and the exposure beside the command, where a reviewer sees them.

## Applies when

- A data command is added, removed, renamed, or changes its argument, result, or flags.
- A change to the desktop addon's or the phone façade's data calls or sync host calls, or to `HostCommands`
  consumers.
- Web-only changes do not need this file; web calls `@koloda/db-sqlite` directly.

## Rejected designs

- No per-command NAPI method or UniFFI export — that is the copying this ruling removes.
- No copy of the sync host in a host's crate — two copies of the same calls drift apart.
- No TS types written by hand for a command — they drift from Rust; generate them.
- No generated types replacing the Zod types — web has no Rust, and Zod validates its inputs.

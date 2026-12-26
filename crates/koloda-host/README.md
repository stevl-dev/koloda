# koloda-host

The data commands of the native hosts: one list of repo calls over JSON, which the desktop addon and the phone's
façade both run.
Not an npm package and not linked by the web host, which calls `@koloda/db-sqlite` directly.

## Where it sits

It links `koloda`, and `koloda-sync` and `koloda-sync-proto` for the sync host.
The desktop addon (`apps/electron/src-rust`) and the phone's façade (`apps/mobile/src-rust`) call `dispatch` on
their database thread, and notify the sync engine after a command whose `notifies_sync` is true.
The desktop runs the two commands that add a card file on a media thread instead (`apps/electron/IPC.md`).
Both hosts run the sync host's calls on a sync thread of their own.
The ruling is `docs/decisions/HOST-COMMANDS.md`.

## Architectural Map

- `src/lib.rs` — crate root, `Exposure`, and `command` (find a command by name).
- `src/commands.rs` — the command list: one `host_commands!` line per command, which builds `HOST_COMMANDS`,
  `dispatch`, and the TS command map.
- `src/optimizer.rs` — the FSRS optimizer host both native hosts run (`OptimizerHost`): runs registered by request
  id, cancelled by it, and run one at a time; progress goes to a callback (desktop) or is read by request id (the
  phone, whose JS polls).
- `src/sync.rs` — the sync host both native hosts run (`SyncHost`): the engine a database file starts, its runner,
  the wire shapes their JS reads, and the `sync.*` error codes (`libs/app` `error-parity.test.ts` parses them).
  The host passes in its secret store and its event sink.
  It keeps the download policies a host set before the engine started, one for images and one for audio and video,
  and gives them to the engine at start; only the phone sets them.
- `src/worker.rs` — the worker thread each host queues its calls on, one job at a time in order.
- `src/wire.rs` — argument and result types that exist only at the host boundary (`IdArgs`, settings arguments,
  attachment bytes as base64).
- `examples/export_ts.rs` — writes `HostCommands`, every type it reaches, `HOST_COMMANDS`, and the optimizer's
  `OptimizationOutcome` to `libs/native-host/src/generated/` (`bun run gen:host-types`);
  `bun run check:host-types` fails when they differ.
  Only the exporter enables the `ts` feature.
- `tests/dispatch.rs` — one test binary: dispatch over an in-memory database, and the command flags.

### Does NOT own (prevent scope creep)

- Domain types, validation, and repos — `koloda`
- Threads, the event sink, the secret store lookup, and the transport to JS — each host
- The sync engine — `koloda-sync`
- Training and applying weights — `koloda::domain::optimizer`
- AI streaming, device files — each host's own code
- Web's types — the Zod schemas in `@koloda/srs`, `@koloda/app`, `@koloda/ai`, and `@koloda/settings`

## Read next

- `docs/decisions/HOST-COMMANDS.md` — what a data command is and who may call it
- `libs/native-host/README.md` — the generated TS types and the test that holds them to Zod

# koloda-host

The data commands of the native hosts: one list of repo calls over JSON, which the desktop addon and the phone's
façade both run.
Not an npm package and not linked by the web host, which calls `@koloda/db-sqlite` directly.

## Where it sits

It links `koloda` and nothing else of ours.
The desktop addon (`apps/electron/src-rust`) and the phone's façade (`apps/mobile/src-rust`) call `dispatch` on
their database thread, and notify the sync engine after a command whose `notifies_sync` is true.
The ruling is `docs/decisions/HOST-COMMANDS.md`.

## Architectural Map

- `src/lib.rs` — crate root, `Exposure`, and `command` (find a command by name).
- `src/commands.rs` — the command list: one `host_commands!` line per command, which builds `HOST_COMMANDS`,
  `dispatch`, and the TS command map.
- `src/wire.rs` — argument and result types that exist only at the host boundary (`IdArgs`, settings arguments,
  attachment bytes as base64).
- `examples/export_ts.rs` — writes `HostCommands`, every type it reaches, and `HOST_COMMANDS` to
  `libs/native-host/src/generated/` (`bun run gen:host-types`); `bun run check:host-types` fails when they differ.
  Only the exporter enables the `ts` feature.
- `tests/dispatch.rs` — one test binary: dispatch over an in-memory database, and the command flags.

### Does NOT own (prevent scope creep)

- Domain types, validation, and repos — `koloda`
- Threads, the sync engine, and the transport to JS — each host
- Sync host calls, the FSRS optimizer, AI streaming, device files — each host's own code
- Web's types — the Zod schemas in `@koloda/srs`, `@koloda/app`, `@koloda/ai`, and `@koloda/settings`

## Read next

- `docs/decisions/HOST-COMMANDS.md` — what a data command is and who may call it
- `libs/native-host/README.md` — the generated TS types and the test that holds them to Zod

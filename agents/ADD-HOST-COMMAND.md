# Adding a Native Host Data Command

A data command is a repo call that the desktop addon and the phone's façade both run through
`koloda_host::dispatch` (`docs/decisions/HOST-COMMANDS.md`).
Web does not run it: web calls `@koloda/db-sqlite` directly.

**Input REQUIRED from user**: what the command reads or writes, and who calls it: the screens on every host,
or only desktop main (as AI secrets are).

Ask for anything missing before editing code.

## Steps

1. **Repo** (`crates/koloda`): the repo function, and its argument and result types, follow `agents/RUST.md`.
   - Give each new argument and result type `#[cfg_attr(feature = "ts", derive(ts_rs::TS))]`,
     as the types in `src/domain/decks.rs` have.
   - A field the TS side may leave out takes `ts(optional)`; a timestamp takes `ts(type = "Date")`.
2. **Command** (`crates/koloda-host/src/commands.rs`): add one line to `host_commands!`, named after the repo function:
   `name(Args) -> Result, sync: <bool>, <Exposure>, |db, args| repo::...;`
   - `()` is "no argument" or "no result"; TS sees it as `null`.
   - An id argument takes `IdArgs`; a shape only the host boundary needs goes in `src/wire.rs`.
   - `sync: true` only for a product write: one that the sync engine pushes to other devices.
     Device-local writes (AI profiles, conversations) and seeding a blank database are `false`.
   - `Renderer` unless no desktop screen may call it; `MainOnly` keeps it off the desktop renderer's channels.
     Say why in a `WHY:` comment above the line when the flag is not the obvious one.
3. **TS types**: run `bun run gen:host-types` and commit `libs/native-host/src/generated/`.
   `bun run check:host-types` fails while they differ from Rust.
   - When a new generated type has a Zod twin, add the pair to `libs/native-host/src/lib/generated-types.test.ts`,
     both ways, with the others.
4. **Query**: add the entry to `Queries` in `libs/core-react`, then wire it on every host:
   - Desktop (`apps/electron-react/src/app/queries.ts`): `invoke("<name>", args)`.
     A `Renderer` command gets its channel by itself (`apps/electron/src/data-ipc.ts`); write no handler.
     Desktop main calls a command through `db.call("<name>", args)`.
   - Phone (`apps/mobile/src/host/queries.ts`): `command(facade, "<name>", args)`, and add the entry to
     `MobileQueries` if a screen uses it.
     Do not regenerate the UniFFI bindings: `dispatch` does not change.
   - Web (`apps/web/src/app/queries.ts`): call the `@koloda/db-sqlite` function.
   - A command that only the assistant calls is wired in each host's tool executor instead
     (`agents/ADD-ASSISTANT-TOOL.md`).
5. **Tests**:
   - Rust: the repo's tests (`agents/RUST.md`); `crates/koloda-host/tests/dispatch.rs` only for a new flag rule.
   - Desktop main: `apps/electron/src/data-ipc.test.ts` checks the channels against `HOST_COMMANDS`; it needs no edit.
   - Phone: a screen test stubs the command by its name in camelCase (`apps/mobile/src/test/fake-facade.ts`).
6. **Verify**: run `bun run check:changed`, and end with a block per `agents/VERIFY.md` that names the screen on each
   host that calls the command.

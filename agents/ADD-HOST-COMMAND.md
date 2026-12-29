# Adding a Native Host Data Command

A data command is a repo call that the desktop addon and the phone both run through `koloda_host::dispatch`
(`docs/decisions/HOST-COMMANDS.md`). Web calls `@koloda/db-sqlite` instead.

Write the repo function (`agents/RUST.md`), add one line to `host_commands!` in
`crates/koloda-host/src/commands.rs`, named after it, and run `bun run gen:host-types`.
Then add the query to `Queries` in `libs/core-react` and wire it on each host; types point at the gaps.

## Choices nothing checks

- `sync: true` only for a product write that syncs.
  Device-local writes (AI profiles, conversations) and seeding a blank database are `false`.
- `Renderer` unless no desktop screen may call it; `MainOnly` keeps it off the renderer's channels.
  Explain a non-obvious flag with a `WHY:` comment.
- A field TS may leave out takes `ts(optional)`; a timestamp takes `ts(type = "Date")`.
- A generated type with a Zod twin joins `libs/native-host/src/lib/generated-types.test.ts`, both ways.

## Traps

- Do not write an IPC handler: a `Renderer` command gets its channel by itself.
- Do not regenerate the UniFFI bindings: `dispatch` does not change.
- A command only the assistant calls is wired in each host's tool executor (`agents/ADD-ASSISTANT-TOOL.md`).

Add app checks that name the screen on each host that calls the command.

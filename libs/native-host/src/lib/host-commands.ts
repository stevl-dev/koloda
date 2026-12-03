/**
 * The native hosts' data commands, typed from the files `crates/koloda-host` generates
 * (`docs/decisions/HOST-COMMANDS.md`).
 */
import { HOST_COMMANDS } from "../generated/HostCommandList";
import type { HostCommands } from "../generated/HostCommands";

export { HOST_COMMANDS };
export type { HostCommands };

export type HostCommandName = keyof HostCommands;

export type HostCommandArgs<C extends HostCommandName> = HostCommands[C]["args"];

// WHY: a command with no result answers `null` (Rust `()`); callers treat it as `void`.
export type HostCommandResult<C extends HostCommandName> = [HostCommands[C]["result"]] extends [null]
  ? void
  : HostCommands[C]["result"];

/** A command the desktop renderer may call; the others are main-only. */
export type RendererCommandName = Extract<(typeof HOST_COMMANDS)[number], { exposure: "renderer" }>["name"];

export const RENDERER_COMMANDS: readonly RendererCommandName[] = HOST_COMMANDS.filter(
  (command): command is Extract<(typeof HOST_COMMANDS)[number], { exposure: "renderer" }> =>
    command.exposure === "renderer",
).map((command) => command.name);

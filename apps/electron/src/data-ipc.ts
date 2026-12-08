// WHY: deep import — the root barrel reaches `@koloda/app`, which re-exports Lingui macros (as in `wire.ts`).
import { RENDERER_COMMANDS } from "@koloda/native-host/host-commands";
import type { RendererCommandName } from "@koloda/native-host/host-commands";
import type { DataOnlyChannel, IpcArgs } from "@koloda/native-ipc";
import { registerAiIpc } from "./ai-ipc";
import { handleIpc } from "./ipc-handlers";
import type { IpcHandlers } from "./ipc-handlers";
import type { KolodaDb } from "./koloda-db";

// INVARIANT: one channel per `renderer` command, named after it; a `main-only` command, such as
// `get_ai_profile_secrets`, gets none. The arguments cross as the renderer sent them, already through `toWire`, and the result goes back as
// the addon returned it, for the renderer's `fromWire`.
export function registerDataIpc(db: KolodaDb) {
  const forward =
    <C extends RendererCommandName>(name: C) =>
    (_event: unknown, args: IpcArgs<C>) =>
      db.call(name, args);
  // WHY: `Object.fromEntries` erases the keys; `RENDERER_COMMANDS` holds exactly the `DataOnlyChannel` names and
  // `forward` types each handler by its channel, so the cast only restores what the erasure dropped.
  const handlers = Object.fromEntries(RENDERER_COMMANDS.map((name) => [name, forward(name)]));
  handleIpc<DataOnlyChannel>(handlers as unknown as IpcHandlers<DataOnlyChannel>);

  registerAiIpc(db);
}

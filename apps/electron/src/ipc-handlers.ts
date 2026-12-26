import type { Wire } from "@koloda/native-host/wire";
import type { DataIpc, PushChannel, PushIpc, WindowIpc } from "@koloda/native-ipc";
import type { IpcMainInvokeEvent, WebContents } from "electron";
import { ipcMain } from "electron";
import { assertAppSender } from "./app-sender";

type MainIpc = DataIpc & WindowIpc;

type MainChannel = keyof MainIpc;

// WHY: the renderer's `invoke` revives a data channel's result with `fromWire`, so main may answer one with the addon's
// JSON, timestamps still strings.
type HandlerResult<K extends MainChannel> = K extends keyof DataIpc
  ? MainIpc[K]["result"] | Wire<MainIpc[K]["result"]>
  : MainIpc[K]["result"];

export type IpcHandlers<C extends MainChannel> = {
  [K in C]: (event: IpcMainInvokeEvent, args: MainIpc[K]["args"]) => HandlerResult<K> | Promise<HandlerResult<K>>;
};

// INVARIANT: every main handler registers through here, so none can skip the sender check.
// WHY: `NoInfer` makes the caller name the channel union; inferred from the table's own keys, a missing channel or a
// stray key would pass. With no union named, `C` is `never` and any table fails.
export function handleIpc<C extends MainChannel = never>(handlers: IpcHandlers<NoInfer<C>>) {
  // WHY: `Object.entries` erases the key type; the parameter type already checked each entry against its channel.
  for (const [channel, handler] of Object.entries(handlers) as [C, IpcHandlers<C>[C]][]) {
    ipcMain.handle(channel, (event, args: MainIpc[C]["args"]) => {
      assertAppSender(event);
      return handler(event, args);
    });
  }
}

export function sendPush<C extends PushChannel>(contents: WebContents, channel: C, payload: PushIpc[C]) {
  contents.send(channel, payload);
}

// WHY: two events, because a crashed page leaves its `webContents` alive until the window closes: it emits
// `render-process-gone`, and `destroyed` only later, or never while the window stays open.
export function onPageGone(contents: WebContents, callback: () => void) {
  const stop = () => {
    contents.removeListener("destroyed", handleGone);
    contents.removeListener("render-process-gone", handleGone);
  };
  const handleGone = () => {
    stop();
    callback();
  };
  contents.once("destroyed", handleGone);
  contents.once("render-process-gone", handleGone);
  return stop;
}

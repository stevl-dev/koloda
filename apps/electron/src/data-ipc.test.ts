import { RENDERER_COMMANDS } from "@koloda/native-host/host-commands";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDataIpc } from "./data-ipc";
import type { KolodaDb } from "./koloda-db";

const electron = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, args: unknown) => unknown>(),
}));

vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, args: unknown) => unknown) =>
      electron.handlers.set(channel, handler),
  },
}));

// WHY: the sender check reads the frame URL against the app's navigation target; it has its own tests.
vi.mock("./app-sender", () => ({ assertAppSender: vi.fn() }));

function register() {
  const call = vi.fn(async (name: string, args: unknown) => ({ name, args }));
  registerDataIpc({ call } as unknown as KolodaDb);
  return call;
}

const AI_CHANNELS = ["cmd_ai_list_models", "cmd_ai_chat_stream", "cmd_ai_abort"];
const MAIN_ONLY_COMMANDS = ["get_ai_profile_secrets", "add_attachment", "add_attachment_file", "get_attachment_file"];

describe("data channels", () => {
  afterEach(() => electron.handlers.clear());

  it("registers one channel per renderer command, and none for a main-only command", () => {
    register();

    const dataChannels = [...electron.handlers.keys()].filter((channel) => !AI_CHANNELS.includes(channel));
    expect(dataChannels.sort()).toEqual([...RENDERER_COMMANDS].sort());
    for (const name of MAIN_ONLY_COMMANDS) expect(electron.handlers.has(name)).toBe(false);
  });

  it("forwards a channel's arguments to the command of the same name", async () => {
    const call = register();

    const result = await electron.handlers.get("get_deck")?.({}, { id: "deck-1" });

    expect(call).toHaveBeenCalledWith("get_deck", { id: "deck-1" });
    expect(result).toEqual({ name: "get_deck", args: { id: "deck-1" } });
  });
});

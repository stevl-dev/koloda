import type * as KolodaAi from "@koloda/ai";
import type { AIProfile, ChatStreamRequest } from "@koloda/ai";
import { AIError } from "@koloda/ai";
import { AI_SETTINGS_SAVED_CHANNEL, AI_STREAM_CHANNEL } from "@koloda/native-ipc";
import type { AiStreamEvent } from "@koloda/native-ipc";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerAiIpc } from "./ai-ipc";

type ChatCall = { request: ChatStreamRequest; signal: AbortSignal; finish: () => void };
type ToolExecutor = NonNullable<ChatStreamRequest["executeTool"]>;

const { electron, clientChat } = vi.hoisted(() => ({
  electron: { handlers: new Map<string, (event: unknown, args: unknown) => unknown>() },
  clientChat: vi.fn<(request: ChatStreamRequest, onChunk: unknown, signal: AbortSignal) => Promise<unknown>>(),
}));

vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, args: unknown) => unknown) =>
      electron.handlers.set(channel, handler),
  },
}));

// WHY: the sender check reads the frame URL against the app's navigation target; it has its own tests.
vi.mock("./app-sender", () => ({ assertAppSender: vi.fn() }));

// WHY: the provider call is the only network edge; the client's chat is replaced so each case drives the run.
vi.mock("@koloda/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof KolodaAi>();
  return {
    ...actual,
    createAIGenerationClient: (secrets: Parameters<typeof actual.createAIGenerationClient>[0]) => ({
      ...actual.createAIGenerationClient(secrets),
      chat: clientChat,
    }),
  };
});

const SECRETS = { provider: "openrouter", apiKey: "sk-or" };
const REQUEST = { messages: [], input: { prompt: "" } } as unknown as ChatStreamRequest;

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve));
}

type Commands = Record<string, (args: never) => unknown>;

// WHY: the stub answers `db.call` by command name; a test overrides the commands it drives.
function registered(commands: Commands = {}) {
  const all: Commands = { get_ai_profile_secrets: async () => SECRETS, ...commands };
  const call = (name: string, args: never) => all[name]?.(args);
  registerAiIpc({ call } as unknown as Parameters<typeof registerAiIpc>[0]);
  const sender = Object.assign(new EventEmitter(), { send: vi.fn(), isDestroyed: () => false });
  const invoke = (channel: string, args: unknown) => electron.handlers.get(channel)?.({ sender }, args);
  const start = (requestId: string, request = REQUEST) =>
    invoke("cmd_ai_chat_stream", { requestId, profileId: "profile-1", request });
  const abort = (requestId: string) => invoke("cmd_ai_abort", { requestId });
  const events = (requestId: string) =>
    sender.send.mock.calls
      .filter(([channel]) => channel === AI_STREAM_CHANNEL)
      .map(([, event]) => event as AiStreamEvent)
      .filter((event) => event.requestId === requestId);
  return { start, abort, events, sender };
}

function pendingChats(): ChatCall[] {
  const calls: ChatCall[] = [];
  clientChat.mockImplementation(
    (request, _onChunk, signal) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        calls.push({ request, signal, finish: () => resolve(undefined) });
      }),
  );
  return calls;
}

const ABORTED = { type: "error", code: "aborted", message: "Aborted" };

describe("desktop AI chat streams", () => {
  afterEach(() => {
    electron.handlers.clear();
    clientChat.mockReset();
  });

  it("aborts only the run its requestId names", async () => {
    const chats = pendingChats();
    const { start, abort, events } = registered();
    await start("req-a");
    await start("req-b");

    abort("req-a");
    await flush();

    expect(events("req-a")).toEqual([{ requestId: "req-a", ...ABORTED }]);
    expect(chats[1]!.signal.aborted).toBe(false);
    chats[1]!.finish();
    await flush();
    expect(events("req-b")).toEqual([{ requestId: "req-b", type: "done" }]);
  });

  it("reports an abort during the secrets read as aborted and never starts the chat", async () => {
    const secrets = deferred<unknown>();
    const { start, abort, events } = registered({ get_ai_profile_secrets: () => secrets.promise });

    const started = start("req-a");
    abort("req-a");
    secrets.resolve(SECRETS);
    await started;

    expect(events("req-a")).toEqual([{ requestId: "req-a", ...ABORTED }]);
    expect(clientChat).not.toHaveBeenCalled();
  });

  // WHY: a crashed page keeps its `webContents`, so it never emits `destroyed` while its window stays open.
  it.each(["destroyed", "render-process-gone"])("aborts every run of a page that is gone (%s)", async (gone) => {
    const chats = pendingChats();
    const { start, sender } = registered();
    await start("req-a");
    await start("req-b");

    sender.emit(gone);

    expect(chats.map((chat) => chat.signal.aborted)).toEqual([true, true]);
  });

  it("never starts the chat of a page that went during the secrets read", async () => {
    const secrets = deferred<unknown>();
    const { start, sender } = registered({ get_ai_profile_secrets: () => secrets.promise });

    const started = start("req-a");
    sender.emit("render-process-gone");
    secrets.resolve(SECRETS);
    await started;

    expect(clientChat).not.toHaveBeenCalled();
  });

  // WHY: a window lives for many runs; a listener left by each would pile up on it.
  it("stops watching the page once a run finished, was aborted, or never got its secrets", async () => {
    const chats = pendingChats();
    let hasSecrets = true;
    const { start, abort, sender } = registered({
      get_ai_profile_secrets: async () => {
        if (!hasSecrets) throw new Error("locked");
        return SECRETS;
      },
    });

    await start("req-a");
    chats[0]!.finish();
    const aborted = start("req-b");
    abort("req-b");
    await aborted;
    hasSecrets = false;
    await expect(start("req-c")).rejects.toThrow();
    await flush();

    expect(sender.eventNames()).toEqual([]);
  });

  it("reports a provider error that races an abort as itself", async () => {
    const { start, abort, events } = registered();
    clientChat.mockImplementation(async () => {
      abort("req-a");
      throw new AIError("ai.http.401", "Unauthorized");
    });

    await start("req-a");
    await flush();

    expect(events("req-a")).toEqual([
      { requestId: "req-a", type: "error", code: "ai.http.401", message: "Unauthorized" },
    ]);
  });
});

describe("desktop chat files", () => {
  afterEach(() => {
    electron.handlers.clear();
    clientChat.mockReset();
  });

  it("binds a file loader that reads the conversation store in main and decodes its bytes", async () => {
    const chats = pendingChats();
    const getConversationAttachment = vi.fn(async ({ id }: { id: string }) =>
      id === "img-1" ? { id, mime: "image/png", size: 3, bytes: Buffer.from([1, 2, 3]).toString("base64") } : null,
    );
    const { start } = registered({ get_conversation_attachment: getConversationAttachment });

    // WHY: the renderer strips functions, so the request arrives without a loader.
    await start("req-a");
    await flush();
    const loadFile = chats[0]!.request.loadFile!;

    const image = await loadFile("img-1");
    expect(image?.mime).toBe("image/png");
    expect(Array.from(image?.bytes ?? [])).toEqual([1, 2, 3]);
    expect(await loadFile("missing")).toBeNull();
  });
});

describe("desktop assistant settings tool", () => {
  afterEach(() => {
    electron.handlers.clear();
    clientChat.mockReset();
  });

  it("reads the stored settings rows and the profiles", async () => {
    const chats = pendingChats();
    const profile: AIProfile = {
      id: "01900000-0000-7000-8000-000000000001",
      title: "OR",
      secrets: { provider: "openrouter", apiKey: null },
      hasSecrets: true,
      createdAt: new Date(),
    };
    const { start } = registered({
      get_settings: async ({ name }: { name: string }) =>
        name === "interface" ? { content: { language: "ru" } } : null,
      get_ai_profiles: async () => [profile],
    });
    await start("req-a", { ...REQUEST, tools: ["get_settings"] });
    const execute = chats[0]!.request.executeTool as ToolExecutor;

    const output = await execute("get_settings", {});

    expect(output).toMatchObject({
      interface: { language: "ru" },
      ai: { profiles: [{ title: "OR", provider: "openrouter", allowedModels: "all", hasKey: true }] },
    });
  });
});

describe("desktop assistant change_settings tool", () => {
  afterEach(() => {
    electron.handlers.clear();
    clientChat.mockReset();
  });

  it("pushes a save that lands after the run was aborted to the window that ran it", async () => {
    const chats = pendingChats();
    const save = deferred<unknown[]>();
    const { start, abort, sender } = registered({
      set_settings_values: () => save.promise,
    });
    await start("req-a", { ...REQUEST, tools: ["change_settings"] });
    const execute = chats[0]!.request.executeTool as ToolExecutor;

    const changing = execute("change_settings", { changes: [{ field: "interface.language", value: "ru" }] });
    await flush();
    // The user cancels while the save is under way; the save still lands.
    abort("req-a");
    save.resolve(["en"]);
    await changing;

    expect(sender.send).toHaveBeenCalledWith(AI_SETTINGS_SAVED_CHANNEL, {
      changes: [{ field: "interface.language", from: "en", to: "ru" }],
    });
  });
});

describe("desktop assistant lessons tool", () => {
  afterEach(() => {
    electron.handlers.clear();
    clientChat.mockReset();
  });

  // WHY: no `dueAt` crosses; Rust reads the lessons due as of now.
  it("reads one deck's counts", async () => {
    const chats = pendingChats();
    const deckId = "01900000-0000-7000-8000-000000000002";
    const counts = { untouched: 3, learn: 0, review: 1, total: 4 };
    const getLessons = vi.fn(async (_params: { filters?: { deckIds?: string[] } }) => ({
      total: counts,
      decks: [{ id: deckId, title: "Spanish", ...counts }],
    }));
    const limit = { value: null, counts: true };
    const { start } = registered({
      get_lessons: getLessons,
      get_todays_review_totals: async () => ({
        dailyLimits: { total: null, untouched: limit, learn: limit, review: limit },
        reviewTotals: { untouched: 0, learn: 0, review: 0, total: 0 },
      }),
      get_settings: async () => ({ content: { dayStartsAt: "04:00" } }),
    });
    await start("req-a", { ...REQUEST, tools: ["get_lessons_today"] });
    const execute = chats[0]!.request.executeTool as ToolExecutor;

    const output = await execute("get_lessons_today", { deckId });

    expect(getLessons).toHaveBeenCalledWith({ filters: { deckIds: [deckId] } });
    expect(output).toMatchObject({ deck: { deckId, title: "Spanish" }, types: { new: { available: 3 } } });
  });
});

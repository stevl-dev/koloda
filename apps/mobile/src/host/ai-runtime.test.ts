import type { AISecrets, ChatStreamRequest } from "@koloda/ai";
import { createAIGenerationClient } from "@koloda/ai";
import { createMobileAIRuntime } from "./ai-runtime";
import { fakeFacade } from "../test/fake-facade";

// WHY: Jest runs CommonJS and cannot evaluate the provider packages' dynamic `import()`; `libs/ai` tests the
// providers, so this file checks what the runtime hands them.
jest.mock("@koloda/ai", () => ({ ...jest.requireActual("@koloda/ai"), createAIGenerationClient: jest.fn() }));

const secrets: AISecrets = { provider: "openrouter", apiKey: "sk-secret-key" };

const request: ChatStreamRequest = {
  messages: [{ role: "user", content: "Hi" }],
  input: { modelId: "small" },
  tools: ["list_decks", "propose_cards", "change_settings", "get_app_info"],
};

describe("createMobileAIRuntime", () => {
  beforeEach(() => jest.mocked(createAIGenerationClient).mockReset());

  it("chats with the profile's stored secrets and offers every tool the request names", async () => {
    const chat = jest.fn(async () => undefined);
    jest.mocked(createAIGenerationClient).mockReturnValue({ provider: "openrouter", listModels: jest.fn(), chat });
    const facade = fakeFacade({
      getAiProfileSecrets: async (args) => (JSON.parse(args).id === "p1" ? JSON.stringify(secrets) : "null"),
    });
    const onChunk = jest.fn();
    const { signal } = new AbortController();

    await createMobileAIRuntime(facade).chat("p1", request, onChunk, signal);

    expect(createAIGenerationClient).toHaveBeenCalledWith(secrets);
    expect(chat).toHaveBeenCalledWith(
      expect.objectContaining({ messages: request.messages, tools: request.tools }),
      onChunk,
      signal,
    );
  });

  it("reads a request's files from the conversation's stored files", async () => {
    const chat = jest.fn(async (_request: ChatStreamRequest) => undefined);
    jest.mocked(createAIGenerationClient).mockReturnValue({ provider: "openrouter", listModels: jest.fn(), chat });
    const facade = fakeFacade({
      getAiProfileSecrets: async () => JSON.stringify(secrets),
      getConversationAttachment: async (args) =>
        JSON.parse(args).id === "f1"
          ? JSON.stringify({ id: "f1", bytes: "aGk=", mime: "text/plain", size: 2, width: null, height: null })
          : "null",
    });

    await createMobileAIRuntime(facade).chat("p1", request, jest.fn(), new AbortController().signal);
    const { loadFile } = chat.mock.calls[0][0];

    expect(await loadFile?.("f1")).toEqual({ bytes: new Uint8Array([0x68, 0x69]), mime: "text/plain" });
    expect(await loadFile?.("gone")).toBeNull();
  });

  function ollamaAt(baseUrl: string) {
    const chat = jest.fn(async () => undefined);
    jest.mocked(createAIGenerationClient).mockReturnValue({ provider: "ollama", listModels: jest.fn(), chat });
    const facade = fakeFacade({ getAiProfileSecrets: async () => JSON.stringify({ provider: "ollama", baseUrl }) });
    const run = createMobileAIRuntime(facade).chat("p1", request, jest.fn(), new AbortController().signal);
    return { chat, run };
  }

  it("refuses a stored base URL on plain http to a public host before any request", async () => {
    const { run } = ollamaAt("http://example.com:11434");

    await expect(run).rejects.toMatchObject({ code: "ai.plain-http-public-host" });
    expect(createAIGenerationClient).not.toHaveBeenCalled();
  });

  it("sends to a stored base URL on plain http to the local network", async () => {
    const { chat, run } = ollamaAt("http://192.168.1.10:11434");

    await run;
    expect(chat).toHaveBeenCalled();
  });

  // Runs a tool the way the provider client would, through the executor the runtime handed it.
  async function runTool(facade: ReturnType<typeof fakeFacade>, name: string, input: unknown = {}) {
    let handed: ChatStreamRequest | undefined;
    const chat = jest.fn(async (chatRequest: ChatStreamRequest) => {
      handed = chatRequest;
      return undefined;
    });
    jest.mocked(createAIGenerationClient).mockReturnValue({ provider: "openrouter", listModels: jest.fn(), chat });
    await createMobileAIRuntime(facade).chat("p1", request, () => {}, new AbortController().signal);
    return { output: await handed?.executeTool?.(name, input), helpCorpus: handed?.helpCorpus };
  }

  it("lists decks with their card counts from the façade", async () => {
    const facade = fakeFacade({
      getAiProfileSecrets: async () => JSON.stringify(secrets),
      getDecks: async () => JSON.stringify([{ id: "d1", title: "Spanish", templateId: "t1", notes: null }]),
      getTemplates: async () =>
        JSON.stringify([{ id: "t1", title: "Basic", content: { fields: [{ id: 1, title: "Front" }] } }]),
      getCardCounts: async () => JSON.stringify([{ deckId: "d1", count: 3 }]),
    });

    expect((await runTool(facade, "list_decks")).output).toMatchObject({
      decks: [{ deckId: "d1", title: "Spanish", cardCount: 3, templateTitle: "Basic", fieldTitles: ["Front"] }],
    });
  });

  it("reports a saved settings change to the runtime's subscribers", async () => {
    const facade = fakeFacade({
      getAiProfileSecrets: async () => JSON.stringify(secrets),
      getSettings: async () => JSON.stringify({ content: { language: "en", scheme: "light" } }),
      setSettings: async () => {},
    });
    let handed: ChatStreamRequest | undefined;
    const chat = jest.fn(async (chatRequest: ChatStreamRequest) => {
      handed = chatRequest;
      return undefined;
    });
    jest.mocked(createAIGenerationClient).mockReturnValue({ provider: "openrouter", listModels: jest.fn(), chat });
    const runtime = createMobileAIRuntime(facade);
    const listener = jest.fn();
    runtime.subscribeSettingsSaved(listener);
    await runtime.chat("p1", request, () => {}, new AbortController().signal);

    await handed?.executeTool?.("change_settings", { changes: [{ field: "interface.language", value: "ru" }] });

    expect(listener.mock.calls).toEqual([[[{ field: "interface.language", from: "en", to: "ru" }]]]);
  });

  it("tells the model it runs in the mobile app, with the phone's sync state", async () => {
    const facade = fakeFacade({
      getAiProfileSecrets: async () => JSON.stringify(secrets),
      syncStatus: async () =>
        JSON.stringify({
          state: { type: "notEnrolled" },
          lastSuccessAt: null,
          pending: 0,
          held: 0,
          heldForSpace: 0,
          heldForApp: 0,
          uploads: 0,
          fetches: 0,
          hold: null,
          isOverQuota: false,
        }),
    });

    expect((await runTool(facade, "get_app_info")).output).toEqual({ app: "mobile", sync: { state: "not set up" } });
  });

  it("lists and reads the phone's help, which keeps the specs' Mobile App sections", async () => {
    const facade = fakeFacade({ getAiProfileSecrets: async () => JSON.stringify(secrets) });

    const { output, helpCorpus } = await runTool(facade, "read_help_topic", { topic: "decks", section: "Mobile App" });

    expect(output).toMatchObject({ title: "Decks", section: "Mobile App" });
    const decks = helpCorpus?.find((topic) => topic.id === "decks");
    expect(decks?.sections.map((section) => section.heading)).toContain("Mobile App");
  });

  it("fails with not-found when the profile has no stored secrets", async () => {
    const facade = fakeFacade({ getAiProfileSecrets: async () => "null" });

    const error = await createMobileAIRuntime(facade)
      .chat("gone", request, () => {}, new AbortController().signal)
      .catch((e: unknown) => e);

    expect(error).toMatchObject({ code: "not-found.ai-profile" });
    expect(createAIGenerationClient).not.toHaveBeenCalled();
  });

  it("gives a runtime with no crypto a randomUUID that the façade mints", () => {
    const realCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true, writable: true });
    try {
      createMobileAIRuntime(fakeFacade({ newId: () => "0190a000-0000-7000-8000-000000000001" }));

      expect((globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.()).toBe(
        "0190a000-0000-7000-8000-000000000001",
      );
    } finally {
      if (realCrypto) Object.defineProperty(globalThis, "crypto", realCrypto);
    }
  });
});

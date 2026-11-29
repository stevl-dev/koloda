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
  tools: ["list_decks"],
};

describe("createMobileAIRuntime", () => {
  beforeEach(() => jest.mocked(createAIGenerationClient).mockReset());

  it("chats with the profile's stored secrets and sends the model no tools", async () => {
    const chat = jest.fn(async () => undefined);
    jest.mocked(createAIGenerationClient).mockReturnValue({ provider: "openrouter", listModels: jest.fn(), chat });
    const facade = fakeFacade({ getAiProfileSecrets: async (id) => (id === "p1" ? JSON.stringify(secrets) : "null") });
    const onChunk = jest.fn();
    const { signal } = new AbortController();

    await createMobileAIRuntime(facade).chat("p1", request, onChunk, signal);

    expect(createAIGenerationClient).toHaveBeenCalledWith(secrets);
    expect(chat).toHaveBeenCalledWith({ messages: request.messages, input: request.input }, onChunk, signal);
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

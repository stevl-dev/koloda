import { afterEach, describe, expect, it, vi } from "vitest";
import type * as KolodaAi from "@koloda/ai";
import type { ChatStreamRequest } from "@koloda/ai";
import {
  addAlgorithm,
  addDeck,
  addEntries,
  addTemplate,
  applyPendingMigrations,
  getCards,
  getSettings,
  openDb,
  setSettings,
} from "@koloda/db-sqlite";
import { DEFAULT_FSRS_ALGORITHM, DEFAULT_TEMPLATE } from "@koloda/srs";
import type { DB } from "@koloda/db-sqlite";
import { AppError, DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import { addAIProfile } from "./ai";
import type * as WebAi from "./ai";
import { createWebAIRuntime } from "./ai-runtime";

type ToolExecutor = NonNullable<ChatStreamRequest["executeTool"]>;

const { loadAIProfileSecrets, clientChat } = vi.hoisted(() => ({
  loadAIProfileSecrets: vi.fn(async () => ({ provider: "openrouter", apiKey: "sk-or" })),
  clientChat: vi.fn(async (_request: { executeTool?: unknown }) => undefined),
}));

vi.mock("./ai", async (importOriginal) => ({
  ...(await importOriginal<typeof WebAi>()),
  loadAIProfileSecrets,
}));

// WHY: the tool executor is reachable only through a chat request; the client is stubbed to hand it back.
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("web AIRuntime listModels", () => {
  it("reports a failed model fetch with an AI error code", async () => {
    // Twin: `cmd_ai_list_models` wraps the same call in `wrapAIError` (apps/electron/src/ai-ipc.ts).
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );

    await expect(createWebAIRuntime({} as DB).listModels("profile-1")).rejects.toMatchObject({ code: "ai.network" });
  });
});

describe("web AIRuntime secrets read", () => {
  const readError = new AppError("db.get", "IndexedDB read failed");

  function stubModels() {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: [{ id: "vendor/model-1", name: "Model 1" }] }), { status: 200 }),
      ),
    );
  }

  it("reports a failed read with no cached secrets as the read's error, not as a missing profile", async () => {
    loadAIProfileSecrets.mockRejectedValueOnce(readError);

    await expect(createWebAIRuntime({} as DB).listModels("profile-1")).rejects.toBe(readError);
  });

  it("uses the last loaded secrets when a later read fails", async () => {
    stubModels();
    const runtime = createWebAIRuntime({} as DB);
    await runtime.listModels("profile-1");
    loadAIProfileSecrets.mockRejectedValueOnce(readError);

    await expect(runtime.listModels("profile-1")).resolves.toEqual([expect.objectContaining({ id: "vendor/model-1" })]);
  });
});

describe("web assistant settings tool", () => {
  async function toolExecutor(db: DB): Promise<ToolExecutor> {
    clientChat.mockClear();
    const request = { messages: [], input: { prompt: "" }, tools: ["get_settings"] };
    await createWebAIRuntime(db).chat("profile-1", request as never, () => {}, new AbortController().signal);
    return clientChat.mock.calls[0]![0].executeTool as ToolExecutor;
  }

  it("reads the stored rows and never returns the key the web row holds", async () => {
    const db = await openDb({ idbName: `koloda-web-ai-runtime-${crypto.randomUUID()}` });
    await applyPendingMigrations(db);
    await setSettings(db, { name: "interface", content: { language: "ru" } });
    await addAIProfile(db, { title: "OR", secrets: { provider: "openrouter", apiKey: "sk-or-web-secret" } });
    const execute = await toolExecutor(db);

    const output = await execute("get_settings", {});

    expect(output).toMatchObject({
      interface: { language: "ru" },
      ai: { profiles: [{ title: "OR", provider: "openrouter", allowedModels: "all", hasKey: true }] },
    });
    expect(JSON.stringify(output)).not.toContain("sk-or-web-secret");
    await db.close();
  });
});

describe("web assistant change_settings tool", () => {
  async function openLearningDb(): Promise<DB> {
    const db = await openDb({ idbName: `koloda-web-ai-runtime-${crypto.randomUUID()}` });
    await applyPendingMigrations(db);
    await setSettings(db, { name: "learning", content: DEFAULT_LEARNING_SETTINGS });
    return db;
  }

  async function toolExecutor(db: DB): Promise<ToolExecutor> {
    clientChat.mockClear();
    const request = { messages: [], input: { prompt: "" }, tools: ["change_settings"] };
    await createWebAIRuntime(db).chat("profile-1", request as never, () => {}, new AbortController().signal);
    return clientChat.mock.calls[0]![0].executeTool as ToolExecutor;
  }

  it("saves a null daily limit as no limit, not as the default", async () => {
    const db = await openLearningDb();
    const execute = await toolExecutor(db);

    await execute("change_settings", { changes: [{ field: "learning.dailyLimits.review.value", value: null }] });

    const saved = await getSettings(db, "learning");
    expect(saved?.content.dailyLimits.review).toEqual({ value: null, counts: true });
    await db.close();
  });

  // The AI SDK runs every tool call of one model step at once.
  it("keeps both changes of two calls that run at once", async () => {
    const db = await openLearningDb();
    const execute = await toolExecutor(db);

    await Promise.all([
      execute("change_settings", { changes: [{ field: "learning.dailyLimits.untouched.value", value: 7 }] }),
      execute("change_settings", { changes: [{ field: "learning.dayStartsAt", value: "04:00" }] }),
    ]);

    const saved = await getSettings(db, "learning");
    expect(saved?.content).toMatchObject({ dailyLimits: { untouched: { value: 7 } }, dayStartsAt: "04:00" });
    await db.close();
  });

  it("keeps one call's change when another that runs at once fails, which saves none of its own", async () => {
    const db = await openLearningDb();
    await setSettings(db, { name: "interface", content: { scheme: "light" } });
    const execute = await toolExecutor(db);

    const results = await Promise.allSettled([
      execute("change_settings", {
        changes: [
          { field: "learning.dayStartsAt", value: "04:00" },
          { field: "interface.dateFormat", value: "nonsense" },
        ],
      }),
      execute("change_settings", { changes: [{ field: "learning.dailyLimits.untouched.value", value: 7 }] }),
    ]);

    expect(results.map(({ status }) => status)).toEqual(["rejected", "fulfilled"]);
    const saved = await getSettings(db, "learning");
    expect(saved?.content).toMatchObject({
      dailyLimits: { untouched: { value: 7 } },
      dayStartsAt: DEFAULT_LEARNING_SETTINGS.dayStartsAt,
    });
    await db.close();
  });

  it("reports a saved change to the runtime's subscribers until they unsubscribe", async () => {
    const db = await openLearningDb();
    clientChat.mockClear();
    const runtime = createWebAIRuntime(db);
    const listener = vi.fn();
    const unsubscribe = runtime.subscribeSettingsSaved(listener);
    const request = { messages: [], input: { prompt: "" }, tools: ["change_settings"] };
    await runtime.chat("profile-1", request as never, () => {}, new AbortController().signal);
    const execute = clientChat.mock.calls[0]![0].executeTool as ToolExecutor;

    await execute("change_settings", { changes: [{ field: "learning.dayStartsAt", value: "04:00" }] });
    unsubscribe();
    await execute("change_settings", { changes: [{ field: "learning.dayStartsAt", value: "06:00" }] });

    expect(listener.mock.calls).toEqual([
      [[{ field: "learning.dayStartsAt", from: DEFAULT_LEARNING_SETTINGS.dayStartsAt, to: "04:00" }]],
    ]);
    await db.close();
  });

  it("rejects a counted limit above Total as the learning screen does, and keeps the row", async () => {
    const db = await openLearningDb();
    const execute = await toolExecutor(db);

    await expect(
      execute("change_settings", { changes: [{ field: "learning.dailyLimits.untouched.value", value: 500 }] }),
    ).rejects.toThrow();

    const saved = await getSettings(db, "learning");
    expect(saved?.content.dailyLimits).toMatchObject({ untouched: DEFAULT_LEARNING_SETTINGS.dailyLimits.untouched });
    await db.close();
  });
});

describe("web assistant on a deck whose template has two layouts", () => {
  async function toolExecutor(db: DB): Promise<ToolExecutor> {
    clientChat.mockClear();
    const request = { messages: [], input: { prompt: "" }, tools: ["list_decks", "get_deck_cards", "propose_cards"] };
    await createWebAIRuntime(db).chat("profile-1", request as never, () => {}, new AbortController().signal);
    return clientChat.mock.calls[0]![0].executeTool as ToolExecutor;
  }

  it("adds an accepted proposal as one entry with two cards, then reads it once and counts both", async () => {
    const db = await openDb({ idbName: `koloda-web-ai-runtime-${crypto.randomUUID()}` });
    await applyPendingMigrations(db);
    const algorithm = await addAlgorithm(db, { title: "Algorithm", content: DEFAULT_FSRS_ALGORITHM });
    const base = structuredClone(DEFAULT_TEMPLATE);
    const [front, back] = base.content.fields;
    const template = await addTemplate(db, {
      ...base,
      content: {
        ...base.content,
        layouts: [
          base.content.layouts[0]!,
          {
            id: "01900000-0000-7000-8000-0000000000b2",
            title: "Backward",
            items: [
              { field: back!.id, operation: "display" },
              { field: front!.id, operation: "reveal" },
            ],
          },
        ],
      },
    });
    const deck = await addDeck(db, { title: "Spanish", algorithmId: algorithm.id, templateId: template.id });
    const execute = await toolExecutor(db);
    const signal = new AbortController().signal;

    const proposal = (await execute(
      "propose_cards",
      { deckId: deck.id, cards: [{ fields: { [front!.title]: "hola", [back!.title]: "hello" } }] },
      signal,
    )) as { templateId: string; cards: { fields: Record<string, string> }[] };
    expect(proposal.cards).toHaveLength(1);
    // WHY: as the proposal's Add does, each accepted item is sent as one entry.
    await addEntries(
      db,
      proposal.cards.map(({ fields }) => ({
        deckId: deck.id,
        templateId: proposal.templateId,
        content: Object.fromEntries(template.content.fields.map((field) => [field.id, { text: fields[field.title]! }])),
      })),
    );

    expect(await getCards(db, { deckId: deck.id })).toHaveLength(2);
    expect(await execute("list_decks", {}, signal)).toMatchObject({
      decks: [{ deckId: deck.id, cardCount: 2, entryCount: 1 }],
    });
    expect(await execute("get_deck_cards", { deckId: deck.id }, signal)).toMatchObject({
      totalCards: 2,
      totalEntries: 1,
      cards: [{ fields: { [front!.title]: "hola", [back!.title]: "hello" } }],
    });
    await db.close();
  });
});

import type { AIProfile, AIRuntime, AISecrets } from "@koloda/ai";
import {
  AIError,
  aiSecretsValidation,
  createAIGenerationClient,
  createAssistantToolExecutor,
  fetchModels,
  toAIError,
  wrapAIError,
} from "@koloda/ai";
import type { SyncStatus } from "@koloda/app";
import type { AllowedSettings, SettingsName } from "@koloda/settings";
import type { Algorithm, Card, Deck, LessonsResult, Template, TodaysReviewTotals } from "@koloda/srs";
import type { KolodaFacade } from "./facade";
import { read, wireArgs } from "./facade";

// INVARIANT: the only reader of `getAiProfileSecrets` (`docs/decisions/MOBILE-HOST.md`).
// Secrets live in one call's scope: never in an atom, a query, a log line, or an error's details.
async function loadSecrets(facade: KolodaFacade, profileId: string): Promise<AISecrets> {
  const raw = await read<unknown>(() => facade.getAiProfileSecrets(profileId));
  if (raw == null) throw new AIError("not-found.ai-profile", "No secrets loaded for AI profile");
  try {
    return aiSecretsValidation.parse(raw);
  } catch (error) {
    throw toAIError(error);
  }
}

// WORKAROUND: Hermes has no `crypto`, and `ai-sdk-ollama` mints each stream part's id with `crypto.randomUUID()`,
// so an Ollama reply would throw on its first chunk. The façade mints UUIDs in Rust.
function installRandomUUID(facade: KolodaFacade): void {
  const scope = globalThis as { crypto?: { randomUUID?: () => string } };
  scope.crypto ??= {};
  scope.crypto.randomUUID ??= () => facade.newId();
}

// WHY: the phone shows neither proposed cards nor a settings change's Undo yet, so the model is not offered those tools.
const TOOLS_WITHOUT_UI: ReadonlySet<string> = new Set(["propose_cards", "change_settings"]);

function createMobileToolExecutor(facade: KolodaFacade) {
  return createAssistantToolExecutor({
    getDecks: () => read<Deck[]>(() => facade.getDecks()),
    getTemplates: () => read<Template[]>(() => facade.getTemplates()),
    getAlgorithms: () => read<Algorithm[]>(() => facade.getAlgorithms()),
    getCards: ({ deckId }) => read<Card[]>(() => facade.getCards(wireArgs({ deckId }))),
    getCardCounts: async () => {
      const rows = await read<Array<{ deckId: string; count: number }>>(() => facade.getCardCounts());
      return Object.fromEntries(rows.map((row) => [row.deckId, row.count]));
    },
    getSettings: async (name) =>
      (await read<AllowedSettings<SettingsName> | null>(() => facade.getSettings(name)))?.content ?? null,
    getAIProfiles: () => read<AIProfile[]>(() => facade.getAiProfiles()),
    getLessons: (filters) => read<LessonsResult>(() => facade.getLessons(wireArgs({ dueAt: Date.now(), filters }))),
    getTodaysReviewTotals: () => read<TodaysReviewTotals>(() => facade.getTodaysReviewTotals()),
    getAppInfo: async () => ({ app: "mobile", syncStatus: await read<SyncStatus>(() => facade.syncStatus()) }),
    createDeck: (input) => read<Deck>(() => facade.addDeck(wireArgs(input))),
    setSettings: (name, content) => read(() => facade.setSettings(wireArgs({ name, content }))),
  });
}

export function createMobileAIRuntime(facade: KolodaFacade): AIRuntime {
  installRandomUUID(facade);
  const executeTool = createMobileToolExecutor(facade);
  return {
    listModels: async (profileId) => {
      const secrets = await loadSecrets(facade, profileId);
      return wrapAIError(() => fetchModels(secrets));
    },
    chat: async (profileId, request, onChunk, abortSignal) => {
      const secrets = await loadSecrets(facade, profileId);
      const tools = request.tools?.filter((name) => !TOOLS_WITHOUT_UI.has(name));
      return createAIGenerationClient(secrets).chat({ ...request, tools, executeTool }, onChunk, abortSignal);
    },
  };
}

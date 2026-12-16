import type { AIRuntime, AISecrets, ConversationFile, SettingsChange } from "@koloda/ai";
import {
  AIError,
  aiSecretsValidation,
  createAIGenerationClient,
  createAssistantToolExecutor,
  fetchModels,
  toAIError,
  wrapAIError,
} from "@koloda/ai";
import { MOBILE_HELP_CORPUS } from "@koloda/ai/help/mobile";
import { isPlainHttpToPublicHost } from "@koloda/settings-react/ai-settings";
import type { SyncStatus } from "@koloda/app";
import { base64ToBytes } from "@koloda/native-host";
import { summarizeStatistics } from "@koloda/srs";
import type { KolodaFacade } from "./facade";
import { command, read } from "./facade";

// INVARIANT: the only caller of `get_ai_profile_secrets` (`docs/decisions/MOBILE-HOST.md`).
// Secrets live in one call's scope: never in an atom, a query, a log line, or an error's details.
async function loadSecrets(facade: KolodaFacade, profileId: string): Promise<AISecrets> {
  const raw: unknown = await command(facade, "get_ai_profile_secrets", { id: profileId });
  if (raw == null) throw new AIError("not-found.ai-profile", "No secrets loaded for AI profile");
  let secrets: AISecrets;
  try {
    secrets = aiSecretsValidation.parse(raw);
  } catch (error) {
    throw toAIError(error);
  }
  // WHY: the editor refuses such a URL, but a profile saved before it did can still hold one, and release builds let
  // Android send plain http anywhere (AI-PROVIDERS.md §Mobile App).
  if ("baseUrl" in secrets && isPlainHttpToPublicHost(secrets.baseUrl)) {
    throw new AIError("ai.plain-http-public-host");
  }
  return secrets;
}

// WORKAROUND: Hermes has no `crypto`, and `ai-sdk-ollama` mints each stream part's id with `crypto.randomUUID()`,
// so an Ollama reply would throw on its first chunk. The façade mints UUIDs in Rust.
function installRandomUUID(facade: KolodaFacade): void {
  const scope = globalThis as { crypto?: { randomUUID?: () => string } };
  scope.crypto ??= {};
  scope.crypto.randomUUID ??= () => facade.newId();
}

function createMobileToolExecutor(facade: KolodaFacade, onSettingsSaved: (changes: SettingsChange[]) => void) {
  return createAssistantToolExecutor({
    getDecks: () => command(facade, "get_decks", null),
    getTemplates: () => command(facade, "get_templates", null),
    getAlgorithms: () => command(facade, "get_algorithms", null),
    getCards: ({ deckId }) => command(facade, "get_cards", { deckId }),
    getCardCounts: async () => {
      const rows = await command(facade, "get_card_counts", null);
      return Object.fromEntries(rows.map((row) => [row.deckId, { cards: row.count, entries: row.entryCount }]));
    },
    getSettings: async (name) => (await command(facade, "get_settings", { name }))?.content ?? null,
    getAIProfiles: () => command(facade, "get_ai_profiles", null),
    // WHY: no `dueAt` crosses; Rust reads the lessons due as of now.
    getLessons: (filters) => command(facade, "get_lessons", { filters }),
    getTodaysReviewTotals: () => command(facade, "get_todays_review_totals", null),
    getStatisticsSummary: async ({ deckId, period }) =>
      summarizeStatistics(await command(facade, "get_statistics", { deckId, withSubdecks: true }), period),
    getAppInfo: async () => ({ app: "mobile", syncStatus: await read<SyncStatus>(() => facade.syncStatus()) }),
    help: MOBILE_HELP_CORPUS,
    createDeck: (input) => command(facade, "add_deck", input),
    setSettings: (name, content) => command(facade, "set_settings", { name, content }),
    onSettingsSaved,
  });
}

async function loadChatFile(facade: KolodaFacade, id: string): Promise<ConversationFile | null> {
  const attachment = await command(facade, "get_conversation_attachment", { id });
  return attachment && { bytes: base64ToBytes(attachment.bytes), mime: attachment.mime };
}

export function createMobileAIRuntime(facade: KolodaFacade): AIRuntime {
  installRandomUUID(facade);
  const settingsSavedListeners = new Set<(changes: SettingsChange[]) => void>();
  const executeTool = createMobileToolExecutor(facade, (changes) => {
    for (const listener of settingsSavedListeners) listener(changes);
  });
  return {
    listModels: async (profileId) => {
      const secrets = await loadSecrets(facade, profileId);
      return wrapAIError(() => fetchModels(secrets));
    },
    chat: async (profileId, request, onChunk, abortSignal) => {
      const secrets = await loadSecrets(facade, profileId);
      return createAIGenerationClient(secrets).chat(
        { ...request, executeTool, helpCorpus: MOBILE_HELP_CORPUS, loadFile: (id) => loadChatFile(facade, id) },
        onChunk,
        abortSignal,
      );
    },
    subscribeSettingsSaved: (listener) => {
      settingsSavedListeners.add(listener);
      return () => settingsSavedListeners.delete(listener);
    },
  };
}

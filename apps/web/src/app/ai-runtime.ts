import type { AIRuntime, AISecrets, SettingsChange } from "@koloda/ai";
import { createAIGenerationClient, createAssistantToolExecutor, fetchModels, wrapAIError } from "@koloda/ai";
import { DESKTOP_HELP_CORPUS } from "@koloda/ai/help/desktop";
import { AppError } from "@koloda/app";
import type { DB } from "@koloda/db-sqlite";
import {
  addDeck,
  getAlgorithms,
  getCardCounts,
  getCards,
  getConversationAttachment,
  getConversationAttachmentBytes,
  getDecks,
  getLessons,
  getSettings,
  getStatistics,
  getTemplates,
  setSettingsValues,
  getTodaysReviewTotals,
} from "@koloda/db-sqlite";
import { summarizeStatistics } from "@koloda/srs";
import { getAIProfiles, loadAIProfileSecrets } from "./ai";

function createWebToolExecutor(db: DB, onSettingsSaved: (changes: SettingsChange[]) => void) {
  return createAssistantToolExecutor({
    getDecks: () => getDecks(db),
    getTemplates: () => getTemplates(db),
    getAlgorithms: () => getAlgorithms(db),
    getCards: ({ deckId }) => getCards(db, { deckId }),
    getCardCounts: () => getCardCounts(db),
    getSettings: async (name) => (await getSettings(db, name))?.content ?? null,
    getAIProfiles: () => getAIProfiles(db),
    getLessons: (filters) => getLessons(db, new Date(), filters),
    getTodaysReviewTotals: () => getTodaysReviewTotals(db),
    getStatisticsSummary: async ({ deckId, period }) =>
      summarizeStatistics(await getStatistics(db, { deckId, withSubdecks: true }), period),
    getAppInfo: async () => ({ app: "web" }),
    help: DESKTOP_HELP_CORPUS,
    createDeck: (input) => addDeck(db, input),
    setSettingsValues: (values) => setSettingsValues(db, { values }),
    onSettingsSaved,
  });
}

async function loadWebFile(db: DB, attachmentId: string) {
  const [attachment, bytes] = await Promise.all([
    getConversationAttachment(db, attachmentId),
    getConversationAttachmentBytes(db, attachmentId),
  ]);
  return attachment && bytes ? { bytes, mime: attachment.mime } : null;
}

// INVARIANT: Web host adapter. Loads usable secrets from SQLite only at call
// time inside this module — never expose them to shared React / React Query.
export function createWebAIRuntime(db: DB): AIRuntime {
  const settingsSavedListeners = new Set<(changes: SettingsChange[]) => void>();
  const webToolExecutor = createWebToolExecutor(db, (changes) => {
    for (const listener of settingsSavedListeners) listener(changes);
  });
  // WHY: every SQLite statement persists through IndexedDB, so a storage write
  // failure (real quota exhaustion, e2e write-failure sim) fails the secrets
  // read too. Chat must survive that — keep the last successfully loaded
  // secrets per profile as a host-side fallback so an in-flight run is not
  // killed by a read hiccup; a fresh read refreshes the cache whenever the DB
  // is readable and secrets still never leave this module.
  const secretsFallback = new Map<string, AISecrets>();

  const loadSecrets = async (profileId: string): Promise<AISecrets | null> => {
    let secrets: AISecrets | null;
    try {
      secrets = await loadAIProfileSecrets(db, profileId);
    } catch (error) {
      // WHY: with nothing cached, the read's own error tells the user more than "AI profile not found".
      // Desktop twin: `loadSecrets` in apps/electron/src/ai-ipc.ts rethrows the read error.
      const cached = secretsFallback.get(profileId);
      if (!cached) throw error;
      return cached;
    }
    if (secrets) secretsFallback.set(profileId, secrets);
    return secrets;
  };

  return {
    listModels: async (profileId) => {
      const secrets = await loadSecrets(profileId);
      // WHY: Match the native host — a missing/secretless profile is an error,
      // not an empty catalog, so the picker shows its error row instead of "No models".
      if (!secrets) throw new AppError("not-found.ai-profile", "No secrets loaded for AI profile");
      return wrapAIError(() => fetchModels(secrets));
    },
    // WHY: Web has no IPC transport — ignore host requestId (logs already recorded it).
    chat: async (profileId, request, onChunk, abortSignal, _requestId) => {
      const secrets = await loadSecrets(profileId);
      if (!secrets) throw new AppError("not-found.ai-profile", "No secrets loaded for AI profile");
      const client = createAIGenerationClient(secrets);
      // WHY: unlike desktop, web has no IPC hop, so the executor binds directly and onToolEvent passes through.
      const requestWithExecutor =
        request.tools != null && request.tools.length > 0
          ? { ...request, executeTool: webToolExecutor, helpCorpus: DESKTOP_HELP_CORPUS }
          : request;
      const loadFile = (attachmentId: string) => loadWebFile(db, attachmentId);
      return client.chat({ ...requestWithExecutor, loadFile }, onChunk, abortSignal);
    },
    subscribeSettingsSaved: (listener) => {
      settingsSavedListeners.add(listener);
      return () => settingsSavedListeners.delete(listener);
    },
  };
}

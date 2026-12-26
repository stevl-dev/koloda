import type { AISecrets, AssistantToolEvent, ChatStreamChunk, ChatStreamRequest } from "@koloda/ai";
import {
  AIError,
  aiSecretsValidation,
  createAIGenerationClient,
  createAssistantToolExecutor,
  fetchModels,
  isAIError,
  toAIError,
  wrapAIError,
} from "@koloda/ai";
import { DESKTOP_HELP_CORPUS } from "@koloda/ai/help/desktop";
import type { AiChannel, AiStreamEvent } from "@koloda/native-ipc";
import { AI_SETTINGS_SAVED_CHANNEL, AI_STREAM_CHANNEL } from "@koloda/native-ipc";
import { summarizeStatistics } from "@koloda/srs/statistics-views";
import type { WebContents } from "electron";
import { handleIpc, onPageGone, sendPush } from "./ipc-handlers";
import { command } from "./koloda-db";
import type { KolodaDb } from "./koloda-db";

type AiIpcDb = Pick<KolodaDb, "call" | "syncStatus">;

// INVARIANT: Correlate concurrent streams by requestId; abort must cancel only that run.
const activeControllers = new Map<string, AbortController>();

function sendStreamEvent(sender: WebContents, event: AiStreamEvent) {
  if (sender.isDestroyed()) return;
  sendPush(sender, AI_STREAM_CHANNEL, event);
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function toStreamError(error: unknown): Pick<Extract<AiStreamEvent, { type: "error" }>, "code" | "message"> {
  const aiError = isAIError(error) ? error : toAIError(error);
  return { code: aiError.code, message: aiError.message || aiError.code };
}

function throwIpcError(error: unknown): never {
  const { code, message } = toStreamError(error);
  throw new Error(JSON.stringify({ code, details: message }));
}

async function loadSecrets(db: AiIpcDb, profileId: string): Promise<AISecrets> {
  let raw: unknown;
  try {
    raw = await command(db, "get_ai_profile_secrets", { id: profileId });
  } catch (error) {
    // WHY: NAPI AppError reasons are JSON `{ code, details }`.
    if (error instanceof Error) {
      const start = error.message.indexOf("{");
      const end = error.message.lastIndexOf("}");
      if (start !== -1 && end > start) {
        try {
          const parsed = JSON.parse(error.message.slice(start, end + 1)) as { code?: string; details?: string };
          if (typeof parsed.code === "string") {
            throw new AIError(parsed.code, parsed.details || parsed.code);
          }
        } catch (inner) {
          if (isAIError(inner)) throw inner;
        }
      }
    }
    throw toAIError(error);
  }
  if (raw == null) {
    throw new AIError("not-found.ai-profile", "No secrets loaded for AI profile");
  }
  try {
    return aiSecretsValidation.parse(raw);
  } catch (error) {
    throw toAIError(error);
  }
}

function beginRequest(requestId: string): AbortController {
  activeControllers.get(requestId)?.abort();
  const controller = new AbortController();
  activeControllers.set(requestId, controller);
  return controller;
}

function endRequest(requestId: string, controller: AbortController) {
  if (activeControllers.get(requestId) === controller) {
    activeControllers.delete(requestId);
  }
}

// WHY: a raw Error does not survive structured clone — tool errors cross IPC as text.
function toToolErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createChatToolExecutor(db: AiIpcDb, sender: WebContents) {
  return createAssistantToolExecutor({
    getDecks: () => command(db, "get_decks", null),
    getTemplates: () => command(db, "get_templates", null),
    getAlgorithms: () => command(db, "get_algorithms", null),
    getCards: ({ deckId }) => command(db, "get_cards", { deckId }),
    getCardCounts: async () =>
      Object.fromEntries(
        (await command(db, "get_card_counts", null)).map((row) => [
          row.deckId,
          { cards: row.count, entries: row.entryCount },
        ]),
      ),
    getSettings: async (name) => (await command(db, "get_settings", { name }))?.content ?? null,
    getAIProfiles: () => command(db, "get_ai_profiles", null),
    getLessons: (filters) => command(db, "get_lessons", { filters }),
    getTodaysReviewTotals: () => command(db, "get_todays_review_totals", null),
    getStatisticsSummary: async ({ deckId, period }) =>
      summarizeStatistics(await command(db, "get_statistics", { deckId, withSubdecks: true }), period),
    getAppInfo: async () => ({ app: "desktop", syncStatus: await db.syncStatus() }),
    help: DESKTOP_HELP_CORPUS,
    createDeck: (input) => command(db, "add_deck", input),
    setSettingsValues: (values) => command(db, "set_settings_values", { values }),
    onSettingsSaved: (changes) => {
      if (!sender.isDestroyed()) sendPush(sender, AI_SETTINGS_SAVED_CHANNEL, { changes });
    },
  });
}

function sendToolEvent(sender: WebContents, requestId: string, toolEvent: AssistantToolEvent) {
  if (toolEvent.kind === "toolCall") {
    sendStreamEvent(sender, { requestId, type: "toolCall", call: toolEvent.call });
    return;
  }
  sendStreamEvent(sender, {
    requestId,
    type: "toolResult",
    callId: toolEvent.callId,
    ...(toolEvent.output !== undefined ? { output: toolEvent.output } : {}),
    ...(toolEvent.error !== undefined ? { error: toToolErrorMessage(toolEvent.error) } : {}),
  });
}

async function loadChatFile(db: AiIpcDb, attachmentId: string) {
  const attachment = await command(db, "get_conversation_attachment", { id: attachmentId });
  return attachment && { bytes: Buffer.from(attachment.bytes, "base64"), mime: attachment.mime };
}

// WHY: functions do not cross IPC — the renderer strips them; main recreates the
// executor and the file loader over KolodaDb and streams tool events back on the existing channel.
function bindChatTools(
  db: AiIpcDb,
  sender: WebContents,
  requestId: string,
  request: ChatStreamRequest,
): ChatStreamRequest {
  const loadFile = (attachmentId: string) => loadChatFile(db, attachmentId);
  if (request.tools == null || request.tools.length === 0) return { ...request, loadFile };
  return {
    ...request,
    executeTool: createChatToolExecutor(db, sender),
    helpCorpus: DESKTOP_HELP_CORPUS,
    onToolEvent: (toolEvent) => sendToolEvent(sender, requestId, toolEvent),
    loadFile,
  };
}

export function registerAiIpc(db: AiIpcDb) {
  handleIpc<AiChannel>({
    cmd_ai_list_models: async (_event, args) => {
      try {
        const secrets = await loadSecrets(db, args.profileId);
        return await wrapAIError(() => fetchModels(secrets));
      } catch (error) {
        throwIpcError(error);
      }
    },

    cmd_ai_chat_stream: async (event, args) => {
      const { requestId, profileId, request } = args;
      const sender = event.sender;
      // WHY: Register before any work so cmd_ai_abort during start binds to this run.
      const controller = beginRequest(requestId);
      // WHY: with its page gone nobody can read or stop the run, and its tools would go on writing.
      const stopWatching = onPageGone(sender, () => controller.abort());
      const finish = () => {
        stopWatching();
        endRequest(requestId, controller);
      };

      let secrets: AISecrets;
      try {
        secrets = await loadSecrets(db, profileId);
      } catch (error) {
        finish();
        throwIpcError(error);
      }

      if (controller.signal.aborted) {
        finish();
        sendStreamEvent(sender, { requestId, type: "error", code: "aborted", message: "Aborted" });
        return;
      }

      void (async () => {
        try {
          const client = createAIGenerationClient(secrets);
          const usage = await client.chat(
            bindChatTools(db, sender, requestId, request),
            (chunk: ChatStreamChunk) => {
              sendStreamEvent(sender, { requestId, type: "chunk", chunk });
            },
            controller.signal,
          );
          sendStreamEvent(sender, { requestId, type: "done", usage });
        } catch (error) {
          // WHY: Only AbortError is cancel. Prefer provider errors over a racing
          // aborted signal so auth/network failures are not reported as Aborted.
          if (isAbortError(error)) {
            sendStreamEvent(sender, { requestId, type: "error", code: "aborted", message: "Aborted" });
            return;
          }
          const { code, message } = toStreamError(error);
          sendStreamEvent(sender, { requestId, type: "error", code, message });
        } finally {
          finish();
        }
      })();
    },

    cmd_ai_abort: (_event, args) => {
      activeControllers.get(args.requestId)?.abort();
    },
  });
}

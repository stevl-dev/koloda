import { streamChatWithOpenRouter } from "../chat-stream";
import { AIError, throwForAIResponse } from "../error";
import type { AIModel } from "../models";
import type { AIGenerationClient, AIProviderEntry } from "../provider-registry";
import type { AISecrets } from "../provider-secrets";
import { isPresentApiKey } from "../provider-secrets";

export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

type OpenRouterReasoning = {
  mandatory?: boolean;
  default_enabled?: boolean;
  supported_efforts?: string[];
  default_effort?: string;
};

type OpenRouterModelData = Pick<AIModel, "id" | "name" | "context_length"> & {
  reasoning?: OpenRouterReasoning;
  architecture?: { input_modalities?: unknown };
};

type OpenRouterModelsResponse = { data: OpenRouterModelData[] };

export async function fetchOpenRouterModels(): Promise<AIModel[]> {
  const response = await throwForAIResponse(
    await fetch(OPENROUTER_MODELS_URL, {
      headers: { "Content-Type": "application/json" },
    }),
  );

  const data: OpenRouterModelsResponse = await response.json();
  if (!Array.isArray(data.data)) throw new AIError("ai.invalid-response");

  return data.data
    .filter((model) => model.id.includes("/"))
    .map((model) => {
      const efforts = model.reasoning?.supported_efforts;
      const inputModalities = model.architecture?.input_modalities;
      return {
        id: model.id,
        name: model.name,
        context_length: model.context_length,
        has_image_input: Array.isArray(inputModalities) ? inputModalities.includes("image") : undefined,
        has_pdf_input: Array.isArray(inputModalities) ? inputModalities.includes("file") : undefined,
        supported_reasoning_levels:
          efforts && efforts.length > 0 ? efforts.map((effort) => ({ effort, description: "" })) : undefined,
        default_reasoning_level: model.reasoning?.default_effort,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function createOpenRouterClient(secrets: Extract<AISecrets, { provider: "openrouter" }>): AIGenerationClient {
  if (!isPresentApiKey(secrets.apiKey)) {
    throw new AIError("validation.settings-ai.providers.api-key", "apiKey is required");
  }
  const resolved = { apiKey: secrets.apiKey };
  return {
    provider: "openrouter",
    listModels: fetchOpenRouterModels,
    chat: (request, onChunk, abortSignal) => streamChatWithOpenRouter(request, onChunk, abortSignal, resolved),
  };
}

export const openrouterProviderEntry: AIProviderEntry = {
  id: "openrouter",
  worksInBrowser: true,
  createClient: (secrets) => createOpenRouterClient(secrets as Extract<AISecrets, { provider: "openrouter" }>),
  fetchModels: () => fetchOpenRouterModels(),
  getMissingSecretFields: (secrets) => {
    const s = secrets as Extract<AISecrets, { provider: "openrouter" }>;
    return isPresentApiKey(s.apiKey) ? [] : ["apiKey"];
  },
};

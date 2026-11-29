import type { AIRuntime, AISecrets } from "@koloda/ai";
import {
  AIError,
  aiSecretsValidation,
  createAIGenerationClient,
  fetchModels,
  toAIError,
  wrapAIError,
} from "@koloda/ai";
import type { KolodaFacade } from "./facade";
import { read } from "./facade";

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

export function createMobileAIRuntime(facade: KolodaFacade): AIRuntime {
  installRandomUUID(facade);
  return {
    listModels: async (profileId) => {
      const secrets = await loadSecrets(facade, profileId);
      return wrapAIError(() => fetchModels(secrets));
    },
    chat: async (profileId, request, onChunk, abortSignal) => {
      const secrets = await loadSecrets(facade, profileId);
      // WHY: the shared request always names the assistant's tools; the phone binds none of them yet, so the model
      // is sent none rather than tools it could call with nothing to run them.
      const { tools: _tools, ...withoutTools } = request;
      return createAIGenerationClient(secrets).chat(withoutTools, onChunk, abortSignal);
    },
  };
}

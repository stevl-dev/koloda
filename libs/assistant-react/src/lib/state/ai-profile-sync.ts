import type { ModelParameter } from "@koloda/ai";
import type { AIProfileState, AIProfileStateUpdater } from "./ai-profile-state";
import type { ConversationReducerState } from "./conversation-types";

/**
 * Dual-write / last-used shapes for AI profile state.
 * Conversation reducer fields and the global localStorage record stay separate
 * stores (see ASSISTANT-AI-PROFILE-STATE.md); this module
 * owns the payloads that keep them in sync.
 */

// WHY: the conversation's stored parameters, not the run's resolved ones. A level the user never chose stays unset, so
// a new conversation follows the model's default (ASSISTANT-AI-PROFILE-STATE.md §Global AI Profile State).
export function lastUsedOnRunStart(
  profileId: string,
  modelId: string,
  modelParameters: ConversationReducerState["modelParameters"],
): AIProfileState {
  return { profileId, modelId, modelParameters: { ...modelParameters } };
}

// INVARIANT: Run starts, profile changes, and model changes return the whole global record so the
// caller replaces it. Merged into the stored record, the empty map would keep
// the old model's parameters (ASSISTANT-AI-PROFILE-STATE.md §Model Picker).
export function profileChangeSync(profileId: string, modelId: string) {
  return {
    conversation: { profileId, modelId, modelParameters: {} as const },
    global: { profileId, modelId, modelParameters: {} } satisfies AIProfileState,
  };
}

export function modelChangeSync(profileId: string | null, modelId: string) {
  return {
    conversation: { modelId, modelParameters: {} as const },
    global: { profileId, modelId, modelParameters: {} } satisfies AIProfileState,
  };
}

export function parameterChangeSync(
  profileId: string | null,
  modelId: string | null,
  type: ModelParameter["type"],
  value: string | null,
) {
  return {
    conversation: { paramType: type, value },
    global: {
      profileId,
      modelId,
      modelParameters: { [type]: value ?? "" },
    } satisfies AIProfileStateUpdater,
  };
}

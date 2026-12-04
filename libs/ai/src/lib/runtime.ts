import type { ChatStreamChunk, ChatStreamRequest } from "./generation";
import type { AIModel, StreamUsage } from "./models";
import type { SettingsChange } from "./settings-changes";

// INVARIANT: Host adapters implement this (Electron main / web). Shared React
// must call by `profileId` only — never with usable secrets. Method shapes mirror
// `AIGenerationClient` so adapters can wrap `createAIGenerationClient`.
export type AIRuntime = {
  listModels: (profileId: string) => Promise<AIModel[]>;
  chat: (
    profileId: string,
    request: ChatStreamRequest,
    onChunk: (chunk: ChatStreamChunk) => void,
    abortSignal: AbortSignal,
    /** Host correlation id; Electron uses this for IPC when provided. */
    requestId?: string,
  ) => Promise<StreamUsage | undefined>;
  // INVARIANT: reports each change `change_settings` saved once its save lands, whether or not its run is still going.
  // A run canceled mid-save drops the tool's result, so this is the only report of a save that lands after the cancel.
  subscribeSettingsSaved: (listener: (changes: SettingsChange[]) => void) => () => void;
};

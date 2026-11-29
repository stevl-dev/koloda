// INVARIANT: DOM-free entry for hosts that render without a DOM (`apps/mobile`): the conversation store, runs,
// persistence, and profile selection every host's chat shares. Add nothing here that imports UI or a DOM global.
export { useConversationPersistence } from "./lib/persistence/use-conversation-persistence";
export { useConversationSaveHost } from "./lib/persistence/use-conversation-save-host";
export type { RunController } from "./lib/runs/run-controller";
export { useAssistantSession } from "./lib/runs/use-assistant-session";
export { shutdownAssistantGracefully, useAssistantEngineHost } from "./lib/runs/use-assistant-engine-host";
export type { ShutdownSubscription } from "./lib/runs/use-assistant-engine-host";
export { setAssistantPromptInputAtom, startParamlessConversationAtom } from "./lib/state/conversation-actions";
export {
  assistantErroredRunAtom,
  assistantIsProcessingAtom,
  assistantMessagesAtom,
  assistantPromptInputAtom,
} from "./lib/state/conversation-selectors";
export { saveStatusAtom } from "./lib/state/conversation-store";
export { useDeleteConversation } from "./lib/ui/use-delete-conversation";
export { useAssistantProfileSelection } from "./lib/use-assistant-profile-selection";

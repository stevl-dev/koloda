// INVARIANT: DOM-free entry for hosts that render without a DOM (`apps/mobile`): the conversation store, runs,
// persistence, and profile selection every host's chat shares. Add nothing here that imports UI or a DOM global.
export { useConversationPersistence } from "./lib/persistence/use-conversation-persistence";
export { useConversationSaveHost } from "./lib/persistence/use-conversation-save-host";
export { resetAssistantEngineForTests } from "./lib/runs/assistant-persistence-host";
export type { RunController } from "./lib/runs/run-controller";
export { useAssistantSession } from "./lib/runs/use-assistant-session";
export { useAssistantEngineHost } from "./lib/runs/use-assistant-engine-host";
export type { AssistantHostSignals, HostSignalSubscription } from "./lib/runs/use-assistant-engine-host";
export { useSettingsChangeHandler } from "./lib/runs/use-settings-change-handler";
export { getAssistantTurnCopyText, getMessageRunId, getUserMessageTimestamp } from "./lib/state/assistant-messages";
export {
  cloneConversationAtom,
  removeAssistantPromptAttachmentAtom,
  setAssistantPromptInputAtom,
  startParamlessConversationAtom,
} from "./lib/state/conversation-actions";
export {
  ATTACHABLE_FILE_TYPES,
  checkFileFormat,
  checkFileSize,
  checkImageFormat,
  getConversationFileKindOfMime,
  getDeclaredFileKind,
  getInputStates,
  isUntypedFileType,
} from "./lib/state/conversation-file-rules";
export type { ConversationFileKind, InputStates } from "./lib/state/conversation-file-rules";
export {
  activeRunConversationIdsAtom,
  assistantConversationCanCloneAtom,
  assistantErroredRunAtom,
  assistantIsProcessingAtom,
  assistantMessagesAtom,
  assistantPromptAttachmentsAtom,
  assistantPromptInputAtom,
  assistantRevertStateAtom,
  assistantRunsAtom,
  loadedConversationIdsAtom,
  turnConversationIdsAtom,
  unreadConversationIdsAtom,
} from "./lib/state/conversation-selectors";
export { closeConversationAtom, saveStatusAtom } from "./lib/state/conversation-store";
export type { BlockedConversationRestore } from "./lib/state/conversation-store";
export { setAIProfileStateStorage } from "./lib/state/ai-profile-state";
export type { AIProfileStateStorage } from "./lib/state/ai-profile-state";
export { isReasoningActivity } from "./lib/state/conversation-types";
export type { AssistantRun, RunActivity, RunToolCall } from "./lib/state/conversation-types";
export { useConversationListAgeLabel } from "./lib/ui/conversation-list-age";
export { useBlockedFileReasons, useConversationFileAttach } from "./lib/ui/use-conversation-file-attach";
export type { AttachableFile, AttachFeedback } from "./lib/ui/use-conversation-file-attach";
export { useDeleteConversation } from "./lib/ui/use-delete-conversation";
export { useMessageTimestampLabel } from "./lib/ui/use-message-timestamp-label";
export { useAddProposedCards, useUnavailableWriteTarget } from "./lib/ui/use-proposed-cards";
export { useResetBlockedConversation } from "./lib/ui/use-reset-blocked-conversation";
export { useUndoSettingsChange } from "./lib/ui/use-undo-settings-change";
export { useAssistantProfileSelection } from "./lib/use-assistant-profile-selection";

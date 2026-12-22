import type { ModelParameter } from "@koloda/ai";
import { useSetAtom } from "jotai";
import type { Getter } from "jotai";
import { useAtomCallback } from "jotai/utils";
import { useCallback } from "react";
import { aiProfileStateAtom } from "../state/ai-profile-state";
import type { ConversationReducerAction } from "../state/conversation-reducer";
import { assistantConversationStateAtom, touchAtom } from "../state/conversation-store";
import { useAssistantRuntimeConfig } from "../use-assistant-runtime-config";
import type { RunController } from "./run-controller";
import { useConversationRuns } from "./use-conversation-runs";
import { useRunOrchestration } from "./use-run-orchestration";

// INVARIANT: outside the hook. `useAtomCallback` returns a new callback when it gets a new function, which would give
// the controller's callbacks a new identity on every render and defeat the memoized turns of both chats.
const readConversationState = (get: Getter) => get(assistantConversationStateAtom);

export type UseAssistantSessionOptions = {
  onStartNewConversation: () => void;
  profileId: string;
  modelId: string;
  modelName: string | undefined;
  modelParameters: ModelParameter[];
};

type UseAssistantSessionReturn = {
  controller: RunController;
};

export function useAssistantSession({
  onStartNewConversation,
  profileId,
  modelId,
  modelName,
  modelParameters,
}: UseAssistantSessionOptions): UseAssistantSessionReturn {
  const setConversationReducerAction = useSetAtom(assistantConversationStateAtom);
  const touch = useSetAtom(touchAtom);
  const rememberLastUsedAIProfile = useSetAtom(aiProfileStateAtom);

  const reasoningEffort = modelParameters.find((p) => p.type === "reasoning_effort")?.value ?? "";

  const { configRef } = useAssistantRuntimeConfig({
    profileId,
    modelId,
    modelName,
    reasoningEffort,
  });

  const readState = useAtomCallback(readConversationState);

  // WHY: Keep three named helpers (dispatch / by-id / local) instead of
  // one options-bag. Collapsing them makes it easy to touch on stream
  // chunks or persist in-memory revertState. `dispatchToConversation`
  // never auto-touches — stream chunks and terminal success/failure/abort
  // call `touch(conversationId)` explicitly in the assistant engine.
  const dispatch = useCallback(
    (action: ConversationReducerAction) => {
      setConversationReducerAction(action);
      touch();
    },
    [setConversationReducerAction, touch],
  );

  const dispatchLocal = useCallback(
    (action: ConversationReducerAction) => {
      setConversationReducerAction(action);
    },
    [setConversationReducerAction],
  );

  const { dispatch: dispatchCommand } = useConversationRuns();

  const handleCancel = useCallback(() => {
    const state = readState();
    const currentActiveRunId = state.activeRunId;
    if (!currentActiveRunId) return;
    const run = state.runs[currentActiveRunId];
    dispatch(["cancelRun", { runId: currentActiveRunId }]);
    // WHY: User cancel is always on the current conversation. Mark read
    // after cancelRun so navigating away does not surface this run as unread
    // (ASSISTANT-CONVERSATION-LIST.md (§Unread Status)).
    setConversationReducerAction(["markRead", { runId: currentActiveRunId }]);
    // WHY: Abort only this run's controller. Other conversations can stream
    // concurrently (same or different mode); canceling must not kill them.
    if (run) dispatchCommand({ type: "cancel", conversationId: state.id, runId: currentActiveRunId });
  }, [dispatch, dispatchCommand, readState, setConversationReducerAction]);

  const handleReset = useCallback(() => {
    onStartNewConversation();
  }, [onStartNewConversation]);

  const orchestrationOptions = {
    configRef,
    readState,
    dispatch,
    dispatchLocal,
    rememberLastUsedAIProfile,
    cancelActiveRun: handleCancel,
    dispatchCommand,
  };
  const { handleGenerate, handleRetry, handleDismissGenerate, handleRevert, handleRestore } =
    useRunOrchestration(orchestrationOptions);

  const controller: RunController = {
    submit: handleGenerate,
    retry: handleRetry,
    cancel: handleCancel,
    reset: handleReset,
    revert: handleRevert,
    restore: handleRestore,
    dismissGenerate: handleDismissGenerate,
  };

  return { controller };
}

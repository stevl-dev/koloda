import { notifyUnfinishedAddDeck, registerAddDeckQueryInvalidator } from "./add-deck-query-invalidation";
import { ensureAssistantEngine } from "./assistant-engine-instance";
import type { AssistantJotaiStore } from "./assistant-engine-instance";
import { SHUTDOWN_FLUSH_TIMEOUT_MS } from "@koloda/assistant";
import { aiRuntimeAtom, refreshKinds } from "@koloda/core-react";
import {
  conversationsAtom,
  dispatchToConversationOnStore,
  touchConversationOnStore,
} from "../state/conversation-store";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useAtomValue, useStore } from "jotai";
import { notifySettingsChanged } from "./settings-change-notification";

function interruptAllStreamingRuns(store: AssistantJotaiStore): void {
  const conversations = store.get(conversationsAtom);
  for (const [conversationId, state] of Object.entries(conversations)) {
    for (const [runId, run] of Object.entries(state.runs)) {
      if (run.status !== "streaming") continue;
      dispatchToConversationOnStore(store, conversationId, ["interruptRun", { runId, reason: "app_shutdown" }]);
      touchConversationOnStore(store, conversationId);
      notifyUnfinishedAddDeck(store, conversationId, runId);
    }
  }
}

// WHY: a resumable host (a backgrounded phone) stops and saves its runs but keeps the engine open for its return.
export function suspendAssistant(store: AssistantJotaiStore): Promise<void> {
  return ensureAssistantEngine(store).dispatch({
    type: "suspend",
    input: {
      interruptActiveRuns: () => interruptAllStreamingRuns(store),
      flushTimeoutMs: SHUTDOWN_FLUSH_TIMEOUT_MS,
    },
  }) as Promise<void>;
}

export function shutdownAssistantGracefully(store: AssistantJotaiStore): Promise<void> {
  return ensureAssistantEngine(store).dispatch({
    type: "shutdown",
    input: {
      interruptActiveRuns: () => interruptAllStreamingRuns(store),
      flushTimeoutMs: SHUTDOWN_FLUSH_TIMEOUT_MS,
    },
  }) as Promise<void>;
}

export type HostSignalSubscription = (onSignal: () => void) => () => void;

export type AssistantHostSignals = {
  // INVARIANT: Shutdown is terminal; the engine accepts no run after it.
  // A host that can resume (a bfcache page, a backgrounded phone) must not fire it when it only pauses.
  subscribeShutdown?: HostSignalSubscription;
  subscribeSuspend?: HostSignalSubscription;
};

/**
 * Application-shell engine host. Owns run AbortControllers, persistence
 * scheduling, and the host's shutdown and suspend signals so leaving the AI route does
 * not drop shutdown coordination or abort background runs. Mount on the app
 * shell (e.g. `App`), not the AI route.
 *
 * Engine/persistence singletons and the execution port live in
 * `assistant-engine-instance.ts` / `assistant-persistence-host.ts` /
 * `assistant-execution-port.ts`; durable-write + delete orchestration in
 * `persistence/conversation-write-adapter.ts`.
 */
export function useAssistantEngineHost({ subscribeShutdown, subscribeSuspend }: AssistantHostSignals): void {
  const store = useStore();
  const queryClient = useQueryClient();
  const aiRuntime = useAtomValue(aiRuntimeAtom);

  ensureAssistantEngine(store);

  // WHY: add_deck writes SQLite from the host binder, outside React Query.
  // This shell outlives the AI route, so a deck created in the background
  // still refreshes a mounted decks list and the template/preset delete guards.
  // The callback stays stable; the ref picks up a replaced QueryClient.
  const queryClientRef = useRef(queryClient);
  useLayoutEffect(() => {
    queryClientRef.current = queryClient;
  });
  useLayoutEffect(() => {
    return registerAddDeckQueryInvalidator(() => {
      refreshKinds(queryClientRef.current, ["decks"]);
    });
  }, []);

  // WHY: change_settings writes from the host binder too, and reports each save whether or not its run is still going.
  useLayoutEffect(() => aiRuntime.subscribeSettingsSaved(notifySettingsChanged), [aiRuntime]);

  // INVARIANT: AI-route/chat unmount must not dispose engine or persistence queues.
  useEffect(() => subscribeShutdown?.(() => void shutdownAssistantGracefully(store)), [store, subscribeShutdown]);
  useEffect(() => subscribeSuspend?.(() => void suspendAssistant(store)), [store, subscribeSuspend]);
}

import { registerAddDeckQueryInvalidator } from "./add-deck-query-invalidation";
import { ensureAssistantEngine } from "./assistant-engine-instance";
import type { AssistantJotaiStore } from "./assistant-engine-instance";
import { SHUTDOWN_FLUSH_TIMEOUT_MS } from "@koloda/assistant";
import { refreshKinds } from "@koloda/core-react";
import {
  conversationsAtom,
  dispatchToConversationOnStore,
  touchConversationOnStore,
} from "../state/conversation-store";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useStore } from "jotai";

function interruptAllStreamingRuns(store: AssistantJotaiStore): void {
  const conversations = store.get(conversationsAtom);
  for (const [conversationId, state] of Object.entries(conversations)) {
    for (const [runId, run] of Object.entries(state.runs)) {
      if (run.status !== "streaming") continue;
      dispatchToConversationOnStore(store, conversationId, ["interruptRun", { runId, reason: "app_shutdown" }]);
      touchConversationOnStore(store, conversationId);
    }
  }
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

// INVARIANT: The signal means terminal shutdown; the engine accepts no run after it.
// A host that can resume (a bfcache page, a backgrounded phone) must not fire it on suspend.
export type ShutdownSubscription = (onShutdown: () => void) => () => void;

/**
 * Application-shell engine host. Owns run AbortControllers, persistence
 * scheduling, and the host's shutdown signal so leaving the AI route does
 * not drop shutdown coordination or abort background runs. Mount on the app
 * shell (e.g. `App`), not the AI route.
 *
 * Engine/persistence singletons and the execution port live in
 * `assistant-engine-instance.ts` / `assistant-persistence-host.ts` /
 * `assistant-execution-port.ts`; durable-write + delete orchestration in
 * `persistence/conversation-write-adapter.ts`.
 */
export function useAssistantEngineHost(subscribeShutdown: ShutdownSubscription): void {
  const store = useStore();
  const queryClient = useQueryClient();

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

  useEffect(() => {
    // INVARIANT: AI-route/chat unmount must not dispose engine or persistence queues.
    return subscribeShutdown(() => void shutdownAssistantGracefully(store));
  }, [store, subscribeShutdown]);
}

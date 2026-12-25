import type { AIRuntime, ChatStreamRequest } from "@koloda/ai";
import { aiRuntimeAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeConversation } from "../state/assistant-conversation.fixtures";
import {
  conversationsAtom,
  currentConversationIdAtom,
  dispatchToConversationOnStore,
  upsertConversationAtom,
} from "../state/conversation-store";
import { resetAssistantEngineForTests } from "./assistant-persistence-host";
import { getAssistantEngine } from "./assistant-engine-instance";
import { suspendAssistant, useAssistantEngineHost } from "./use-assistant-engine-host";
import { useAssistantSession } from "./use-assistant-session";

function createRuntime(chat: AIRuntime["chat"]): AIRuntime {
  return { listModels: async () => [], chat, subscribeSettingsSaved: () => () => {} };
}

describe("add_deck query invalidation", () => {
  beforeEach(() => {
    resetAssistantEngineForTests();
  });

  afterEach(() => {
    resetAssistantEngineForTests();
  });

  function mount(chat: AIRuntime["chat"]) {
    const store = createStore();
    store.set(aiRuntimeAtom, createRuntime(chat));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // A mounted decks list and a deck-usage count that feeds the template delete guard.
    const decks = queryKeys.decks.all();
    const templateDecks = queryKeys.templates.decks("template-1");
    for (const queryKey of [decks, templateDecks]) queryClient.setQueryData(queryKey, []);
    const areDeckCachesStale = () =>
      [decks, templateDecks].map((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated ?? false);

    const view = renderHook(() => useAssistantEngineHost({}), {
      wrapper: function Wrapper({ children }: PropsWithChildren) {
        return (
          <QueryClientProvider client={queryClient}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
          </QueryClientProvider>
        );
      },
    });

    return { store, areDeckCachesStale, unmount: view.unmount };
  }

  async function runChat(store: ReturnType<typeof createStore>, seedRun: boolean) {
    if (seedRun) {
      store.set(upsertConversationAtom, makeConversation("conv-1"));
      dispatchToConversationOnStore(store, "conv-1", [
        "submitTurn",
        { runId: "run-1", text: "make a deck", kind: "chat-text", assistantText: "" },
      ]);
    }
    await getAssistantEngine().dispatch({
      type: "submit",
      conversationId: "conv-1",
      input: {
        kind: "chat",
        runId: "run-1",
        request: { messages: [], input: { modelId: "m" }, tools: ["add_deck", "list_decks"] },
        execution: { profileId: "profile-1" },
      },
    });
  }

  it("invalidates deck caches only after a recorded add_deck success", async () => {
    const { store, areDeckCachesStale, unmount } = mount(async (_profileId, request: ChatStreamRequest) => {
      const onToolEvent = request.onToolEvent;
      if (!onToolEvent) throw new Error("expected onToolEvent");
      onToolEvent({ kind: "toolCall", call: { id: "list-1", name: "list_decks", input: {} } });
      onToolEvent({ kind: "toolResult", callId: "list-1", output: { decks: [] } });
      onToolEvent({ kind: "toolCall", call: { id: "add-err", name: "add_deck", input: { title: "Nope" } } });
      onToolEvent({ kind: "toolResult", callId: "add-err", error: "Template not found" });
      onToolEvent({ kind: "toolCall", call: { id: "add-ok", name: "add_deck", input: { title: "Spanish" } } });
      onToolEvent({
        kind: "toolResult",
        callId: "add-ok",
        output: { deckId: "deck-1", title: "Spanish" },
      });
    });

    await runChat(store, true);

    expect(areDeckCachesStale()).toEqual([true, true]);
    unmount();
  });

  /** A run whose add_deck is still writing when `end` stops it; the host write never sees the signal, only the stream. */
  async function endWhileAddDeckWrites(end: (store: ReturnType<typeof createStore>) => Promise<unknown>) {
    let markWriting!: () => void;
    const isWriting = new Promise<void>((resolve) => {
      markWriting = resolve;
    });
    const { store, areDeckCachesStale, unmount } = mount(
      async (_profileId, request: ChatStreamRequest, _onChunk, abortSignal) => {
        const onToolEvent = request.onToolEvent;
        if (!onToolEvent) throw new Error("expected onToolEvent");
        onToolEvent({ kind: "toolCall", call: { id: "add-1", name: "add_deck", input: { title: "Spanish" } } });
        markWriting();
        await new Promise<never>((_resolve, reject) => {
          abortSignal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
        return undefined;
      },
    );

    const run = runChat(store, true);
    await isWriting;
    expect(areDeckCachesStale()).toEqual([false, false]);

    await end(store);
    await run;

    expect(areDeckCachesStale()).toEqual([true, true]);
    unmount();
    return store.get(conversationsAtom)["conv-1"]?.runs["run-1"]?.status;
  }

  it("invalidates deck caches when the engine cancels a run while add_deck is still writing", async () => {
    const status = await endWhileAddDeckWrites(async () =>
      getAssistantEngine().dispatch({ type: "cancel", conversationId: "conv-1", runId: "run-1" }),
    );

    expect(status).toBe("canceled");
  });

  // The chat's Stop ends the run in the store before it cancels the engine's run.
  it("invalidates deck caches when the user presses Stop while add_deck is still writing", async () => {
    const status = await endWhileAddDeckWrites(async (store) => {
      store.set(currentConversationIdAtom, "conv-1");
      store.set(queriesAtom, {
        getSettingsQuery: () => ({ queryKey: queryKeys.settings.detail("ai"), queryFn: async () => null }),
      } as unknown as Queries);
      const { result, unmount } = renderHook(
        () =>
          useAssistantSession({
            onStartNewConversation: () => {},
            profileId: "prof-1",
            modelId: "model-1",
            modelName: undefined,
            modelParameters: [],
          }),
        {
          wrapper: ({ children }: PropsWithChildren) => (
            <QueryClientProvider client={new QueryClient()}>
              <JotaiProvider store={store}>{children}</JotaiProvider>
            </QueryClientProvider>
          ),
        },
      );
      act(() => result.current.controller.cancel());
      unmount();
    });

    expect(status).toBe("canceled");
  });

  it("invalidates deck caches when the app suspends while add_deck is still writing", async () => {
    expect(await endWhileAddDeckWrites(suspendAssistant)).toBe("interrupted");
  });

  it("does not invalidate when the tool result never lands on a run", async () => {
    const { store, areDeckCachesStale, unmount } = mount(async (_profileId, request: ChatStreamRequest) => {
      const onToolEvent = request.onToolEvent;
      if (!onToolEvent) throw new Error("expected onToolEvent");
      onToolEvent({ kind: "toolCall", call: { id: "add-ok", name: "add_deck", input: { title: "Spanish" } } });
      onToolEvent({
        kind: "toolResult",
        callId: "add-ok",
        output: { deckId: "deck-1", title: "Spanish" },
      });
    });

    await runChat(store, false);

    expect(areDeckCachesStale()).toEqual([false, false]);
    unmount();
  });
});

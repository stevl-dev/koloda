import type { AIRuntime, ChatStreamRequest, SettingsChange } from "@koloda/ai";
import { aiRuntimeAtom } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeConversation } from "../state/assistant-conversation.fixtures";
import { dispatchToConversationOnStore, upsertConversationAtom } from "../state/conversation-store";
import { getAssistantEngine } from "./assistant-engine-instance";
import { resetAssistantEngineForTests } from "./assistant-persistence-host";
import { registerSettingsChangeHandler } from "./settings-change-notification";
import { useAssistantEngineHost } from "./use-assistant-engine-host";

describe("settings change notification", () => {
  beforeEach(() => {
    resetAssistantEngineForTests();
  });

  afterEach(() => {
    resetAssistantEngineForTests();
  });

  function mount(chat: AIRuntime["chat"]) {
    const store = createStore();
    const listeners = new Set<(changes: SettingsChange[]) => void>();
    const reportSaved = (changes: SettingsChange[]) => {
      for (const listener of listeners) listener(changes);
    };
    store.set(aiRuntimeAtom, {
      listModels: async () => [],
      chat,
      subscribeSettingsSaved: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const handler = vi.fn();
    registerSettingsChangeHandler(handler);
    const view = renderHook(() => useAssistantEngineHost({}), {
      wrapper: function Wrapper({ children }: PropsWithChildren) {
        return (
          <QueryClientProvider client={queryClient}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
          </QueryClientProvider>
        );
      },
    });
    return { store, handler, reportSaved, listeners, unmount: view.unmount };
  }

  async function runChat(store: ReturnType<typeof createStore>) {
    store.set(upsertConversationAtom, makeConversation("conv-1"));
    dispatchToConversationOnStore(store, "conv-1", [
      "submitTurn",
      { runId: "run-1", text: "switch to Russian", kind: "chat-text", assistantText: "" },
    ]);
    await getAssistantEngine().dispatch({
      type: "submit",
      conversationId: "conv-1",
      input: {
        kind: "chat",
        runId: "run-1",
        request: { messages: [], input: { modelId: "m" }, tools: ["change_settings"] },
        execution: { profileId: "profile-1" },
      },
    });
  }

  it("passes the saved values once per reported save, not again for the recorded tool result", async () => {
    let reportSaved!: (changes: SettingsChange[]) => void;
    const mounted = mount(async (_profileId, request: ChatStreamRequest) => {
      const onToolEvent = request.onToolEvent;
      if (!onToolEvent) throw new Error("expected onToolEvent");
      const changes: SettingsChange[] = [{ field: "interface.scheme", from: "light", to: "dark" }];
      onToolEvent({
        kind: "toolCall",
        call: { id: "ok", name: "change_settings", input: { changes: [{ field: "interface.scheme", value: "dark" }] } },
      });
      reportSaved(changes);
      onToolEvent({ kind: "toolResult", callId: "ok", output: { changes } });
    });
    reportSaved = mounted.reportSaved;

    await runChat(mounted.store);

    expect(mounted.handler.mock.calls).toEqual([[[{ field: "interface.scheme", value: "dark" }]]]);
    mounted.unmount();
  });

  it("passes a language saved after the run was canceled", async () => {
    let markSaving!: () => void;
    const isSaving = new Promise<void>((resolve) => {
      markSaving = resolve;
    });
    const mounted = mount(async (_profileId, request: ChatStreamRequest, _onChunk, abortSignal) => {
      request.onToolEvent?.({
        kind: "toolCall",
        call: { id: "ok", name: "change_settings", input: { changes: [{ field: "interface.language", value: "ru" }] } },
      });
      markSaving();
      // The host save never sees the signal; only the stream does.
      await new Promise<never>((_resolve, reject) => {
        abortSignal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
      return undefined;
    });

    void runChat(mounted.store);
    await isSaving;
    await getAssistantEngine().dispatch({ type: "cancel", conversationId: "conv-1", runId: "run-1" });
    expect(mounted.handler).not.toHaveBeenCalled();

    // The save lands after the cancel ended the run.
    mounted.reportSaved([{ field: "interface.language", from: "en", to: "ru" }]);

    expect(mounted.handler.mock.calls).toEqual([[[{ field: "interface.language", value: "ru" }]]]);
    mounted.unmount();
  });

  it("stops listening when the host unmounts", () => {
    const { listeners, unmount } = mount(async () => undefined);
    expect(listeners.size).toBe(1);

    unmount();

    expect(listeners.size).toBe(0);
  });
});

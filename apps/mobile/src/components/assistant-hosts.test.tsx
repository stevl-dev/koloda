import type { AIModel, AIProfile, AIRuntime } from "@koloda/ai";
import {
  assistantIsProcessingAtom,
  setAssistantPromptInputAtom,
  startParamlessConversationAtom,
  useAssistantProfileSelection,
  useAssistantSession,
  resetAssistantEngineForTests,
  useConversationPersistence,
} from "@koloda/assistant-react/engine";
import { aiRuntimeAtom } from "@koloda/core-react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { AppState, Pressable, Text } from "react-native";
import type { AppStateStatus } from "react-native";
import { queryProviders, returning } from "../test/cards";
import { AssistantHosts } from "./assistant-hosts";

const PROFILE = {
  id: "01900000-0000-7000-8000-000000000501",
  title: "Local",
  secrets: { provider: "openaiCompatible", baseUrl: "https://llm.example/v1" },
  hasSecrets: false,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
} as unknown as AIProfile;

// A run that streams one chunk, then holds until it is aborted.
function streamingRuntime() {
  return {
    listModels: async () => [{ id: "model-1", name: "Model one" } as AIModel],
    chat: jest.fn<ReturnType<AIRuntime["chat"]>, Parameters<AIRuntime["chat"]>>(
      (_profileId, _request, onChunk, signal) => {
        onChunk({ kind: "text", text: "Partial" });
        return new Promise<undefined>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
        });
      },
    ),
    subscribeSettingsSaved: () => () => {},
  };
}

function Chat() {
  const [conversationId, setConversationId] = useState<string>();
  const selection = useAssistantProfileSelection();
  useConversationPersistence({ conversationId });
  const setPrompt = useSetAtom(setAssistantPromptInputAtom);
  const startNew = useSetAtom(startParamlessConversationAtom);
  const isProcessing = useAtomValue(assistantIsProcessingAtom);
  const { controller } = useAssistantSession({
    onStartNewConversation: startNew,
    profileId: selection.profileId,
    modelId: selection.modelId,
    modelName: selection.modelName,
    modelParameters: selection.modelParameters,
  });

  const send = () => {
    const mintedId = setPrompt("Hello");
    if (mintedId) setConversationId(mintedId);
    void controller.submit("Hello");
  };

  return (
    <>
      {selection.modelId !== "" && (
        <Pressable accessibilityRole="button" onPress={send}>
          <Text>Send</Text>
        </Pressable>
      )}
      {isProcessing && <Text>Streaming</Text>}
    </>
  );
}

type SavedConversation = { state: { runs: Record<string, { status: string; reason?: string }> } };

describe("AssistantHosts", () => {
  // WHY: the test ends with a run still streaming; disposing the engine stops it and its save queue, which would
  // otherwise retry after the screens unmount and keep the worker alive.
  afterEach(() => resetAssistantEngineForTests());

  it("stops and saves a streaming run when the app goes to the background, and runs again on return", async () => {
    const listeners: Array<(state: AppStateStatus) => void> = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => {} };
    });
    const setConversation = jest.fn((data: string) =>
      Promise.resolve(JSON.stringify({ ...JSON.parse(data), createdAt: Date.now() })),
    );
    const { store, Providers } = queryProviders({
      getAiProfiles: returning([PROFILE]),
      getSettings: returning(null),
      getConversation: returning(null),
      getConversations: returning([]),
      setConversation,
    });
    const runtime = streamingRuntime();
    store.set(aiRuntimeAtom, runtime);

    await render(
      <AssistantHosts>
        <Chat />
      </AssistantHosts>,
      { wrapper: Providers },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Send" }));
    expect(await screen.findByText("Streaming")).toBeTruthy();

    await act(async () => {
      for (const listener of listeners) listener("background");
    });

    await waitFor(() => expect(screen.queryByText("Streaming")).toBeNull());
    await waitFor(() => {
      const saved = JSON.parse(setConversation.mock.calls.at(-1)![0]) as SavedConversation;
      expect(Object.values(saved.state.runs)).toEqual([
        expect.objectContaining({ status: "interrupted", reason: "app_shutdown" }),
      ]);
    });

    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Streaming")).toBeTruthy();
    expect(runtime.chat).toHaveBeenCalledTimes(2);
  });
});

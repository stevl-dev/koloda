import { ASSISTANT_TOOL_SPECS } from "@koloda/ai";
import { AssistantDuplicateRunError, AssistantEngineClosedError } from "@koloda/assistant";
import type { AssistantCommand } from "@koloda/assistant";
import { act, renderHook } from "@testing-library/react";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiProfileStateAtom } from "../state/ai-profile-state";
import type { AIProfileState } from "../state/ai-profile-state";
import type { AssistantConversationConfig } from "../state/assistant-conversation-config";
import { userMessageId } from "../state/assistant-messages";
import type { ConversationReducerAction } from "../state/conversation-reducer";
import type { ConversationReducerState } from "../state/conversation-types";
import { initialConversationState } from "../state/conversation-types";
import {
  assistantConversationStateAtom,
  currentConversationIdAtom,
  upsertConversationAtom,
} from "../state/conversation-store";
import { toPersistedState } from "../persistence/conversation-persistence";
import { useRunOrchestration } from "./use-run-orchestration";

const CHAT_TOOLS = Object.keys(ASSISTANT_TOOL_SPECS);

function makeConfig(overrides: Partial<AssistantConversationConfig> = {}): AssistantConversationConfig {
  return {
    profileId: "prof-1",
    modelId: "model-1",
    modelName: "GPT-x",
    temperature: 0.5,
    reasoningEffort: "",
    chatPromptTemplate: null,
    ...overrides,
  };
}

type DispatchCommand = (command: AssistantCommand) => void | Promise<void>;

/** Renders the hook against `store`; collaborators not overridden are inert. */
function orchestrate(
  store: ReturnType<typeof createStore>,
  {
    config = makeConfig(),
    ...overrides
  }: Partial<Parameters<typeof useRunOrchestration>[0]> & { config?: AssistantConversationConfig } = {},
) {
  return renderHook(() =>
    useRunOrchestration({
      configRef: { current: config },
      readState: () => store.get(assistantConversationStateAtom),
      dispatch: (action) => store.set(assistantConversationStateAtom, action),
      dispatchLocal: vi.fn(),
      rememberLastUsedAIProfile: vi.fn(),
      cancelActiveRun: vi.fn(),
      dispatchCommand: vi.fn(),
      ...overrides,
    }),
  );
}

// WHY: `handleRetry` must validate before starting a stream so an invalid
// retry (no prompt/profile/model) never reaches the engine.
describe("useRunOrchestration — handleRetry ordering", () => {
  let calls: Array<{ fn: string; args: unknown[] }>;
  let dispatchCommand: ReturnType<typeof vi.fn<DispatchCommand>>;
  let rememberLastUsedAIProfile: ReturnType<typeof vi.fn<(state: AIProfileState) => void>>;
  let dispatch: (action: ConversationReducerAction) => void;
  let store: ReturnType<typeof createStore>;
  let readState: () => ConversationReducerState;

  beforeEach(() => {
    calls = [];
    dispatchCommand = vi.fn<DispatchCommand>(async (command) => {
      calls.push({ fn: command.type, args: [command] });
    });
    rememberLastUsedAIProfile = vi.fn<(state: AIProfileState) => void>((state) => {
      calls.push({ fn: "rememberLastUsedAIProfile", args: [state] });
    });

    store = createStore();
    dispatch = (action) => store.set(assistantConversationStateAtom, action);
    readState = () => store.get(assistantConversationStateAtom);
  });

  // Seed a conversation into the test store, make it current, and build its
  // state through the real write path so `readState`/`dispatch` see
  // the same shape production does.
  function seedConversation(id: string) {
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id,
      createdAt: new Date(1),
    });
    store.set(currentConversationIdAtom, id);
  }

  // Seed a run through the real production path (one atomic submitTurn);
  // `withUserMessage: false` builds the orphaned-assistant shape that only
  // restore normalization can produce — no reducer action creates it.
  function addChatRun(runId: string, opts: { withUserMessage?: boolean } = {}) {
    const { withUserMessage = true } = opts;
    if (withUserMessage) {
      dispatch(["submitTurn", { runId, text: "hello", kind: "chat-text", assistantText: "" }]);
      return;
    }
    store.set(upsertConversationAtom, {
      ...readState(),
      runs: {
        ...readState().runs,
        [runId]: {
          id: runId,
          status: "streaming",
          cards: [],
          cardStatuses: {},
          toolCalls: [],
          templateFields: null,
          startedAt: new Date(1),
          elapsedSeconds: null,
        },
      },
      messages: [
        {
          id: `assistant-${runId}`,
          role: "assistant",
          parts: [{ type: "text", text: "" }],
          metadata: { kind: "chat-text", runId },
        },
      ],
    });
  }

  it("an invalid retry (no profile) does not start a stream", async () => {
    seedConversation("conv-1");
    addChatRun("run-1");
    dispatch(["runFailed", { runId: "run-1", error: { message: "boom" } }]);
    const cfg = makeConfig({ profileId: "" });

    const { result } = orchestrate(store, { config: cfg, rememberLastUsedAIProfile, dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-1");
    });

    const names = calls.map((c) => c.fn);
    expect(names).not.toContain("retry");
    expect(names).not.toContain("rememberLastUsedAIProfile");
    expect(dispatchCommand).not.toHaveBeenCalled();
  });

  it("an invalid retry (run missing the user message → empty prompt) does not start a stream", async () => {
    seedConversation("conv-1");
    addChatRun("run-2", { withUserMessage: false });
    dispatch(["runFailed", { runId: "run-2", error: { message: "boom" } }]);
    const cfg = makeConfig();

    const { result } = orchestrate(store, { config: cfg, rememberLastUsedAIProfile, dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-2");
    });

    expect(dispatchCommand).not.toHaveBeenCalled();
  });

  it("a valid chat retry remembers profile then dispatches retry command", async () => {
    seedConversation("conv-1");
    addChatRun("run-1");
    dispatch(["runFailed", { runId: "run-1", error: { message: "boom" } }]);
    store.set(upsertConversationAtom, { ...readState(), modelParameters: { reasoning_effort: "high" } });
    const cfg = makeConfig();

    const { result } = orchestrate(store, { config: cfg, rememberLastUsedAIProfile, dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-1");
    });

    const order = calls.map((c) => c.fn);
    expect(order.indexOf("rememberLastUsedAIProfile")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("retry")).toBeGreaterThan(order.indexOf("rememberLastUsedAIProfile"));

    expect(rememberLastUsedAIProfile).toHaveBeenCalledWith({
      profileId: cfg.profileId,
      modelId: cfg.modelId,
      modelParameters: { reasoning_effort: "high" },
    });

    expect(dispatchCommand).toHaveBeenCalledTimes(1);
    const command = dispatchCommand.mock.calls[0]![0] as Extract<AssistantCommand, { type: "retry" }>;
    expect(command.type).toBe("retry");
    expect(command.conversationId).toBe("conv-1");
    expect(command.input.runId).toBe("run-1");
    expect(command.input).not.toHaveProperty("templateFields");
    expect(command.input.modelName).toBe("GPT-x");
    expect(command.input.request).toBeTypeOf("object");
    expect(command.input.request).toMatchObject({ tools: CHAT_TOOLS });
    expect(command.input.execution).toEqual({ profileId: cfg.profileId });
    // WHY: Retry reuses the tail pair as the new prompt — history must exclude
    // it so the provider sees the prompt exactly once, not [user, user].
    expect(command.input.request.messages).toEqual([{ role: "user", content: "hello" }]);
  });

  it("a retry resends the retried message's files with their names", async () => {
    seedConversation("conv-1");
    const imageId = "a".repeat(64);
    const pdfId = "b".repeat(64);
    const image = { url: `conversation-attachment:${imageId}`, mediaType: "image/png" };
    const pdf = { url: `conversation-attachment:${pdfId}`, mediaType: "application/pdf", filename: "chapter.pdf" };
    dispatch([
      "submitTurn",
      { runId: "run-1", text: "", attachments: [image, pdf], kind: "chat-text", assistantText: "" },
    ]);
    dispatch(["runFailed", { runId: "run-1", error: { message: "boom" } }]);

    const { result } = orchestrate(store, { dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-1");
    });

    const command = dispatchCommand.mock.calls[0]![0] as Extract<AssistantCommand, { type: "retry" }>;
    expect(command.input.request.messages).toStrictEqual([
      {
        role: "user",
        content: [
          { type: "file", attachmentId: imageId },
          { type: "file", attachmentId: pdfId, filename: "chapter.pdf" },
        ],
      },
    ]);
  });
});

describe("useRunOrchestration — atomic submitTurn", () => {
  let store: ReturnType<typeof createStore>;
  let dispatch: (action: ConversationReducerAction) => void;
  let readState: () => ConversationReducerState;
  let dispatched: ConversationReducerAction[];
  let dispatchCommand: ReturnType<typeof vi.fn<DispatchCommand>>;
  let callOrder: string[];

  beforeEach(() => {
    dispatched = [];
    callOrder = [];
    store = createStore();
    dispatch = (action) => {
      dispatched.push(action);
      if (action[0] === "submitTurn") callOrder.push("submitTurn");
      store.set(assistantConversationStateAtom, action);
    };
    readState = () => store.get(assistantConversationStateAtom);
    dispatchCommand = vi.fn<DispatchCommand>(() => {
      callOrder.push("command");
      return Promise.resolve();
    });
  });

  it("submits the draft's files with their names into the user message and the request", async () => {
    const pdf = { url: `conversation-attachment:${"b".repeat(64)}`, mediaType: "application/pdf", filename: "a.pdf" };
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id: "conv-1",
      createdAt: new Date(1),
      promptAttachments: [pdf],
    });
    store.set(currentConversationIdAtom, "conv-1");
    const { result } = orchestrate(store, { dispatch, dispatchCommand });

    await act(async () => {
      await result.current.handleGenerate("");
    });

    const command = dispatchCommand.mock.calls[0]![0] as Extract<AssistantCommand, { type: "submit" }>;
    expect(command.input.request.messages.at(-1)).toStrictEqual({
      role: "user",
      content: [{ type: "file", attachmentId: "b".repeat(64), filename: "a.pdf" }],
    });
    expect(readState().messages[0]?.parts).toStrictEqual([{ type: "file", ...pdf }]);
  });

  it.each([
    { label: "the level chosen for its model", modelParameters: { reasoning_effort: "high" } },
    { label: "no level while its model's default applies", modelParameters: {} },
  ])("records the run's model with $label, not another model's", async ({ modelParameters }) => {
    store.set(aiProfileStateAtom, {
      profileId: "prof-1",
      modelId: "model-2",
      modelParameters: { reasoning_effort: "low" },
    });
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id: "conv-1",
      createdAt: new Date(1),
      modelParameters,
    });
    store.set(currentConversationIdAtom, "conv-1");
    const { result } = orchestrate(store, {
      // The picker resolves an unset level to the model's default, which the run sends.
      config: makeConfig({ reasoningEffort: "medium" }),
      dispatch,
      dispatchCommand,
      rememberLastUsedAIProfile: (state) => store.set(aiProfileStateAtom, state),
    });

    await act(async () => {
      await result.current.handleGenerate("Hello");
    });

    expect(store.get(aiProfileStateAtom)).toEqual({ profileId: "prof-1", modelId: "model-1", modelParameters });
  });

  it("handleGenerate dispatches a single submitTurn (not three separate actions)", async () => {
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id: "conv-1",
      createdAt: new Date(1),
    });
    store.set(currentConversationIdAtom, "conv-1");
    const { result } = orchestrate(store, { dispatch, dispatchCommand });

    await act(async () => {
      await result.current.handleGenerate("Hello atomic");
    });

    const turnActions = dispatched.filter((a) => a[0] === "submitTurn");
    expect(turnActions).toHaveLength(1);
    expect(callOrder).toEqual(["command", "submitTurn"]);

    const payload = turnActions[0]![1] as {
      text: string;
      kind: string;
      assistantText: string;
    };
    expect(payload).toMatchObject({
      text: "Hello atomic",
      kind: "chat-text",
      assistantText: "",
    });

    const state = readState();
    expect(state.messages).toHaveLength(2);
    expect(state.activeRunId).not.toBeNull();
    expect(dispatchCommand).toHaveBeenCalledTimes(1);
    expect(dispatchCommand.mock.calls[0]![0]).toMatchObject({
      type: "submit",
      conversationId: "conv-1",
      input: { kind: "chat", request: { tools: CHAT_TOOLS } },
    });
  });
});

describe("useRunOrchestration — retry always chat", () => {
  let store: ReturnType<typeof createStore>;
  let dispatch: (action: ConversationReducerAction) => void;
  let readState: () => ConversationReducerState;
  let dispatchCommand: ReturnType<typeof vi.fn<DispatchCommand>>;

  beforeEach(() => {
    store = createStore();
    dispatch = (action) => store.set(assistantConversationStateAtom, action);
    readState = () => store.get(assistantConversationStateAtom);
    dispatchCommand = vi.fn(() => Promise.resolve());
  });

  function seedConversation(id: string) {
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id,
      createdAt: new Date(1),
    });
    store.set(currentConversationIdAtom, id);
  }

  function addFailedChatRun(runId: string) {
    dispatch(["submitTurn", { runId, text: "hello", kind: "chat-text", assistantText: "" }]);
    dispatch(["runFailed", { runId, error: { message: "boom" } }]);
  }

  it("retrying a run that is not the visible tail is a no-op", async () => {
    seedConversation("conv-1");
    addFailedChatRun("run-1");
    dispatch(["submitTurn", { runId: "run-2", text: "hello", kind: "chat-text", assistantText: "" }]);

    const { result } = orchestrate(store, { dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-1");
    });

    // INVARIANT: Retry is only available on the most recent message pair;
    // the state layer must reject a non-tail retry even though run-1 itself
    // is retryable.
    expect(dispatchCommand).not.toHaveBeenCalled();
    expect(readState().runs["run-1"].status).toBe("failed");
  });

  it("retrying a successful tail is a no-op", async () => {
    seedConversation("conv-1");
    dispatch(["submitTurn", { runId: "run-1", text: "hello", kind: "chat-text", assistantText: "" }]);
    dispatch(["completeRun", { runId: "run-1" }]);

    const { result } = orchestrate(store, { dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-1");
    });

    expect(dispatchCommand).not.toHaveBeenCalled();
    expect(readState().runs["run-1"].status).toBe("success");
  });

  it("retrying a streaming tail is a no-op", async () => {
    seedConversation("conv-1");
    dispatch(["submitTurn", { runId: "run-1", text: "hello", kind: "chat-text", assistantText: "" }]);

    const { result } = orchestrate(store, { dispatchCommand });
    await act(async () => {
      await result.current.handleRetry("run-1");
    });

    expect(dispatchCommand).not.toHaveBeenCalled();
    expect(readState().runs["run-1"].status).toBe("streaming");
  });
});

describe("useRunOrchestration — handleRevert", () => {
  let store: ReturnType<typeof createStore>;
  let dispatch: (action: ConversationReducerAction) => void;
  let readState: () => ConversationReducerState;
  let dispatchLocal: ReturnType<typeof vi.fn<(action: ConversationReducerAction) => void>>;

  beforeEach(() => {
    store = createStore();
    dispatch = (action) => store.set(assistantConversationStateAtom, action);
    readState = () => store.get(assistantConversationStateAtom);
    dispatchLocal = vi.fn((action) => store.set(assistantConversationStateAtom, action));
  });

  it("returns the reverted message's text as the pre-fill", () => {
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id: "conv-1",
      createdAt: new Date(1),
    });
    store.set(currentConversationIdAtom, "conv-1");
    dispatch(["submitTurn", { runId: "run-1", text: "make cards", kind: "chat-text", assistantText: "" }]);
    dispatch(["completeRun", { runId: "run-1" }]);

    const { result } = orchestrate(store, { dispatchLocal });

    let prompt: string | null = null;
    act(() => {
      prompt = result.current.handleRevert(userMessageId("run-1"), "draft");
    });

    expect(prompt).toBe("make cards");
  });

  it("restores the draft typed before the first revert after reverting again", () => {
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id: "conv-1",
      createdAt: new Date(1),
    });
    store.set(currentConversationIdAtom, "conv-1");
    dispatch(["submitTurn", { runId: "run-1", text: "First", kind: "chat-text", assistantText: "" }]);
    dispatch(["completeRun", { runId: "run-1" }]);
    dispatch(["submitTurn", { runId: "run-2", text: "Second", kind: "chat-text", assistantText: "" }]);
    dispatch(["completeRun", { runId: "run-2" }]);

    const { result } = orchestrate(store, { dispatchLocal });

    // The chat shell passes the composer text, which is the last pre-fill after the first revert.
    let restored: string | null = null;
    act(() => {
      const firstPrefill = result.current.handleRevert(userMessageId("run-2"), "my draft");
      result.current.handleRevert(userMessageId("run-1"), firstPrefill ?? "");
      restored = result.current.handleRestore();
    });

    expect(restored).toBe("my draft");
    expect(readState().revertState).toBeNull();
  });

  it("puts a reverted message's files in the composer and gives the held ones back on restore", () => {
    store.set(upsertConversationAtom, { ...initialConversationState, id: "conv-1", createdAt: new Date(1) });
    store.set(currentConversationIdAtom, "conv-1");
    const sent = { url: `conversation-attachment:${"a".repeat(64)}`, mediaType: "text/plain", filename: "words.csv" };
    const held = { url: `conversation-attachment:${"b".repeat(64)}`, mediaType: "image/jpeg" };
    dispatch(["submitTurn", { runId: "run-1", text: "", attachments: [sent], kind: "chat-text", assistantText: "" }]);
    dispatch(["completeRun", { runId: "run-1" }]);
    dispatch(["addPromptAttachment", held]);

    const { result } = orchestrate(store, { dispatchLocal });

    let prompt: string | null = null;
    act(() => {
      prompt = result.current.handleRevert(userMessageId("run-1"), "");
    });
    expect(prompt).toBe("");
    expect(readState().promptAttachments).toStrictEqual([sent]);
    expect(toPersistedState(readState()).promptAttachments).toEqual([held]);

    act(() => {
      result.current.handleRestore();
    });
    expect(readState().promptAttachments).toEqual([held]);
  });
});

describe("useRunOrchestration — submit in-flight guard", () => {
  let store: ReturnType<typeof createStore>;
  let dispatch: (action: ConversationReducerAction) => void;
  let readState: () => ConversationReducerState;

  beforeEach(() => {
    store = createStore();
    dispatch = (action) => store.set(assistantConversationStateAtom, action);
    readState = () => store.get(assistantConversationStateAtom);
  });

  function seedConversation(id: string) {
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id,
      createdAt: new Date(1),
    });
    store.set(currentConversationIdAtom, id);
  }

  function addFailedChatRun(runId: string) {
    dispatch(["submitTurn", { runId, text: "hello", kind: "chat-text", assistantText: "" }]);
    dispatch(["runFailed", { runId, error: { message: "boom" } }]);
  }

  it("same-tick double handleGenerate only starts one submit command", async () => {
    seedConversation("conv-1");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      await gate;
    });
    const { result } = orchestrate(store, { dispatchCommand });

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.handleGenerate("one");
      second = result.current.handleGenerate("two");
    });

    await act(async () => {
      release();
      await Promise.all([first, second]);
    });

    expect(dispatchCommand).toHaveBeenCalledTimes(1);
    expect(dispatchCommand.mock.calls[0]![0]).toMatchObject({ type: "submit" });
  });

  it.each<{ label: string; prompt: string; overrides: Partial<AssistantConversationConfig> }>([
    { label: "an empty prompt", prompt: "", overrides: {} },
    { label: "no resolved model", prompt: "new prompt", overrides: { modelId: "" } },
    { label: "no profile", prompt: "new prompt", overrides: { profileId: "" } },
  ])(
    "a submit with $label in a reverted state keeps the hidden messages and revert state",
    async ({ prompt, overrides }) => {
      seedConversation("conv-1");
      dispatch(["submitTurn", { runId: "run-1", text: "make cards", kind: "chat-text", assistantText: "reply" }]);
      dispatch(["completeRun", { runId: "run-1" }]);
      dispatch([
        "setRevertState",
        { revertedToUserMessageId: userMessageId("run-1"), preRevertInputText: "draft", preRevertAttachments: [] },
      ]);

      const dispatchCommand = vi.fn<DispatchCommand>(() => Promise.resolve());
      const cfg = makeConfig(overrides);
      const { result } = orchestrate(store, { config: cfg, dispatchCommand });

      await act(async () => {
        await result.current.handleGenerate(prompt);
      });

      // INVARIANT: a submit that starts no run never commits the revert, so the hidden pair
      // survives it.
      const state = readState();
      expect(state.revertState).not.toBeNull();
      expect(state.runs["run-1"]).toBeDefined();
      expect(state.messages).toHaveLength(2);
      expect(dispatchCommand).not.toHaveBeenCalled();
    },
  );

  it.each([
    { label: "a duplicate run", error: new AssistantDuplicateRunError("conv-1", "run-new", "run-1") },
    { label: "a closed engine", error: new AssistantEngineClosedError("closed") },
  ])("a submit the engine refuses for $label keeps the hidden messages and revert state", async ({ error }) => {
    seedConversation("conv-1");
    dispatch(["submitTurn", { runId: "run-1", text: "make cards", kind: "chat-text", assistantText: "reply" }]);
    dispatch(["completeRun", { runId: "run-1" }]);
    dispatch([
      "setRevertState",
      { revertedToUserMessageId: userMessageId("run-1"), preRevertInputText: "draft", preRevertAttachments: [] },
    ]);
    const dispatchCommand = vi.fn<DispatchCommand>(() => {
      throw error;
    });
    const { result } = orchestrate(store, { dispatchCommand });

    await act(async () => {
      await result.current.handleGenerate("new prompt");
    });

    const state = readState();
    expect(state.revertState).not.toBeNull();
    expect(state.runs["run-1"]).toBeDefined();
    expect(state.messages).toHaveLength(2);
  });

  it("revert while submit in-flight: resubmit does not commitRevert until guard clears", async () => {
    seedConversation("conv-1");
    const dispatched: ConversationReducerAction[] = [];
    const trackingDispatch = (action: ConversationReducerAction) => {
      dispatched.push(action);
      dispatch(action);
    };

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      await gate;
    });
    const { result } = orchestrate(store, { dispatch: trackingDispatch, dispatchCommand });

    let first!: Promise<void>;
    act(() => {
      first = result.current.handleGenerate("first");
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(dispatchCommand).toHaveBeenCalledTimes(1);

    const activeRunId = readState().activeRunId;
    expect(activeRunId).not.toBeNull();
    const revertTarget = userMessageId(activeRunId!);

    // WHY: Mimic handleRevert while the aborted execute* has not settled —
    // revertState is set but the conversation remains in the in-flight set.
    act(() => {
      dispatch([
        "setRevertState",
        { revertedToUserMessageId: revertTarget, preRevertInputText: "", preRevertAttachments: [] },
      ]);
    });
    expect(readState().revertState).not.toBeNull();

    await act(async () => {
      await result.current.handleGenerate("resubmit-while-inflight");
    });

    expect(dispatched.some((a) => a[0] === "commitRevert")).toBe(false);
    expect(readState().revertState).not.toBeNull();
    expect(dispatchCommand).toHaveBeenCalledTimes(1);

    await act(async () => {
      release();
      await first;
    });

    await act(async () => {
      await result.current.handleGenerate("resubmit-after-clear");
    });

    expect(dispatched.some((a) => a[0] === "commitRevert")).toBe(true);
    expect(readState().revertState).toBeNull();
    expect(dispatchCommand).toHaveBeenCalledTimes(2);
  });

  it("same-tick double handleRetry only starts one retry command", async () => {
    seedConversation("conv-1");
    addFailedChatRun("run-1");

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      await gate;
    });
    const { result } = orchestrate(store, { dispatchCommand });

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.handleRetry("run-1");
      second = result.current.handleRetry("run-1");
    });

    await act(async () => {
      release();
      await Promise.all([first, second]);
    });

    expect(dispatchCommand).toHaveBeenCalledTimes(1);
    expect(dispatchCommand.mock.calls[0]![0]).toMatchObject({ type: "retry" });
  });

  it("A streaming does not block submit on B", async () => {
    seedConversation("A");
    store.set(upsertConversationAtom, {
      ...initialConversationState,
      id: "B",
      createdAt: new Date(2),
    });

    let releaseA!: () => void;
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    const dispatchCommand = vi.fn<DispatchCommand>(async (command) => {
      if (command.type === "submit" && command.conversationId === "A") await gateA;
    });
    const { result } = orchestrate(store, { dispatchCommand });

    let runA!: Promise<void>;
    act(() => {
      runA = result.current.handleGenerate("from A");
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(dispatchCommand).toHaveBeenCalledTimes(1);
    expect(dispatchCommand.mock.calls[0]![0]).toMatchObject({ type: "submit", conversationId: "A" });

    store.set(currentConversationIdAtom, "B");

    await act(async () => {
      await result.current.handleGenerate("from B");
    });

    expect(dispatchCommand).toHaveBeenCalledTimes(2);
    expect(dispatchCommand.mock.calls[1]![0]).toMatchObject({ type: "submit", conversationId: "B" });

    await act(async () => {
      releaseA();
      await runA;
    });
  });

  it("swallows AssistantDuplicateRunError from submit command", async () => {
    seedConversation("conv-1");
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      throw new AssistantDuplicateRunError("conv-1", "run-new", "run-old");
    });
    const { result } = orchestrate(store, { dispatchCommand });

    await act(async () => {
      await expect(result.current.handleGenerate("dup")).resolves.toBeUndefined();
    });

    const state = readState();
    expect(state.messages).toHaveLength(0);
    expect(state.runs).toEqual({});
    expect(state.activeRunId).toBeNull();
  });

  it("sync AssistantDuplicateRunError does not dispatch submitTurn", async () => {
    seedConversation("conv-1");
    const dispatchCommand = vi.fn<DispatchCommand>(() => {
      throw new AssistantDuplicateRunError("conv-1", "run-new", "run-old");
    });
    const dispatched: ConversationReducerAction[] = [];
    const trackingDispatch = (action: ConversationReducerAction) => {
      dispatched.push(action);
      dispatch(action);
    };
    const { result } = orchestrate(store, { dispatch: trackingDispatch, dispatchCommand });

    await act(async () => {
      await expect(result.current.handleGenerate("dup-sync")).resolves.toBeUndefined();
    });

    expect(dispatched.some((a) => a[0] === "submitTurn")).toBe(false);
    expect(readState().messages).toHaveLength(0);
    expect(readState().activeRunId).toBeNull();
  });

  it("closed-engine submit does not leave a streaming placeholder", async () => {
    seedConversation("conv-1");
    const dispatchCommand = vi.fn<DispatchCommand>(() => {
      throw new AssistantEngineClosedError("closed");
    });
    const { result } = orchestrate(store, { dispatchCommand });

    await act(async () => {
      await expect(result.current.handleGenerate("closed")).resolves.toBeUndefined();
    });

    expect(readState().messages).toHaveLength(0);
    expect(readState().runs).toEqual({});
    expect(readState().activeRunId).toBeNull();
  });

  it("async closed-engine submit rolls back the optimistic turn", async () => {
    seedConversation("conv-1");
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      throw new AssistantEngineClosedError("closed");
    });
    const { result } = orchestrate(store, { dispatchCommand });

    await act(async () => {
      await expect(result.current.handleGenerate("closed-async")).resolves.toBeUndefined();
    });

    expect(readState().messages).toHaveLength(0);
    expect(readState().runs).toEqual({});
    expect(readState().activeRunId).toBeNull();
  });

  it("swallows AssistantDuplicateRunError from retry command", async () => {
    seedConversation("conv-1");
    addFailedChatRun("run-1");
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      throw new AssistantDuplicateRunError("conv-1", "run-1", "run-other");
    });
    const { result } = orchestrate(store, { dispatchCommand });

    await act(async () => {
      await expect(result.current.handleRetry("run-1")).resolves.toBeUndefined();
    });
  });

  it("logs non-duplicate errors from submit command instead of rethrowing", async () => {
    seedConversation("conv-1");
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      throw new Error("transport blew up");
    });
    const { result } = orchestrate(store, { dispatchCommand });

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      await expect(result.current.handleGenerate("fail")).resolves.toBeUndefined();
    });
    expect(consoleError).toHaveBeenCalledWith(
      "Assistant command dispatch failed",
      expect.objectContaining({ message: "transport blew up" }),
    );
    consoleError.mockRestore();
    expect(readState().messages).toHaveLength(0);
    expect(readState().runs).toEqual({});
    expect(readState().activeRunId).toBeNull();
  });

  it("logs non-duplicate errors from retry command instead of rethrowing", async () => {
    seedConversation("conv-1");
    addFailedChatRun("run-1");
    const dispatchCommand = vi.fn<DispatchCommand>(async () => {
      throw new Error("retry transport blew up");
    });
    const { result } = orchestrate(store, { dispatchCommand });

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      await expect(result.current.handleRetry("run-1")).resolves.toBeUndefined();
    });

    expect(consoleError).toHaveBeenCalledWith(
      "Assistant command dispatch failed",
      expect.objectContaining({ message: "retry transport blew up" }),
    );
    consoleError.mockRestore();
  });
});

import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resetSettingsChangeHandlerForTests,
  registerSettingsChangeHandler,
} from "../runs/settings-change-notification";
import { makeConversation } from "../state/assistant-conversation.fixtures";
import { conversationsAtom, currentConversationIdAtom, upsertConversationAtom } from "../state/conversation-store";
import type { RunToolCall } from "../state/conversation-types";
import { SettingsChangeUndo } from "./settings-change-undo";

const changes = [
  { field: "learning.dayStartsAt" as const, from: "05:00", to: "04:00" },
  { field: "interface.scheme" as const, from: "light", to: "dark" },
];

describe("SettingsChangeUndo", () => {
  afterEach(() => {
    resetSettingsChangeHandlerForTests();
  });

  const call: RunToolCall = {
    id: "call-1",
    name: "change_settings",
    input: {},
    status: "success",
    output: { changes },
    startedAt: new Date(1),
    elapsedSeconds: 1,
  };

  const PRESET = "01900000-0000-7000-8000-000000000301";
  const TEMPLATE = "01900000-0000-7000-8000-000000000201";

  function renderUndo(toolCall: RunToolCall, saveValues: (data: unknown) => Promise<unknown>) {
    const store = createStore();
    store.set(queriesAtom, {
      // WHY: the error's details dialog reads the hotkeys.
      getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
      setSettingsValuesMutation: () => ({ mutationFn: saveValues }),
      getAlgorithmsQuery: () => ({ queryKey: queryKeys.algorithms.all(), queryFn: async () => [{ id: PRESET }] }),
      getTemplatesQuery: () => ({ queryKey: queryKeys.templates.all(), queryFn: async () => [{ id: TEMPLATE }] }),
    } as unknown as Queries);
    store.set(
      upsertConversationAtom,
      makeConversation("conv-1", {
        runs: {
          r1: {
            id: "r1",
            status: "success",
            cards: [],
            cardStatuses: {},
            toolCalls: [toolCall],
            templateFields: null,
            startedAt: new Date(1),
            elapsedSeconds: 1,
          },
        },
      }),
    );
    store.set(currentConversationIdAtom, "conv-1");
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<SettingsChangeUndo runId="r1" call={toolCall} />, {
      wrapper: ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      ),
    });
    const storedCall = () => store.get(conversationsAtom)["conv-1"]?.runs["r1"]?.toolCalls[0] as RunToolCall;
    return { storedCall };
  }

  it("restores the old values, shows them in the app, and marks the call undone", async () => {
    const shown = vi.fn();
    registerSettingsChangeHandler(shown);
    const saveValues = vi.fn(async (_data: unknown) => ["04:00", "dark"]);
    const { storedCall } = renderUndo(call, saveValues);

    fireEvent.click(screen.getByRole("button", { name: "ai.chat.settings-change.undo" }));

    await waitFor(() => expect(storedCall().undone).toBe(true));
    expect(saveValues.mock.calls.map(([data]) => data)).toEqual([
      {
        values: [
          { name: "learning", path: ["dayStartsAt"], value: "05:00" },
          { name: "interface", path: ["scheme"], value: "light" },
        ],
      },
    ]);
    expect(shown.mock.calls).toEqual([
      [
        [
          { field: "learning.dayStartsAt", value: "05:00" },
          { field: "interface.scheme", value: "light" },
        ],
      ],
    ]);
  });

  it("keeps Undo and shows the error when a save fails, without marking the call undone", async () => {
    const shown = vi.fn();
    registerSettingsChangeHandler(shown);
    const saveValues = vi.fn(async () => {
      throw new Error("validation.settings-interface.scheme");
    });
    const { storedCall } = renderUndo(call, saveValues);

    fireEvent.click(screen.getByRole("button", { name: "ai.chat.settings-change.undo" }));

    expect(await screen.findByRole("button", { name: "error.details" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ai.chat.settings-change.undo" })).toBeTruthy();
    expect(storedCall().undone).toBeUndefined();
    expect(shown).not.toHaveBeenCalled();
  });

  it.each([
    ["learning.defaults.algorithm", PRESET],
    ["learning.defaults.template", TEMPLATE],
  ])("restores %s while it still exists, and refuses once it was deleted", async (field, existing) => {
    const deleted = "01900000-0000-7000-8000-0000000003e7";
    const undoOf = (from: string): RunToolCall => ({
      ...call,
      output: { changes: [{ field, from, to: existing }, changes[1]] },
    });
    const saveValues = vi.fn(async (_data: unknown) => ["04:00", "dark"]);

    const refused = renderUndo(undoOf(deleted), saveValues);
    fireEvent.click(screen.getByRole("button", { name: "ai.chat.settings-change.undo" }));
    expect(await screen.findByRole("button", { name: "error.details" })).toBeTruthy();
    expect(saveValues).not.toHaveBeenCalled();
    expect(refused.storedCall().undone).toBeUndefined();
    cleanup();

    const restored = renderUndo(undoOf(existing), saveValues);
    fireEvent.click(screen.getByRole("button", { name: "ai.chat.settings-change.undo" }));
    await waitFor(() => expect(restored.storedCall().undone).toBe(true));
  });

  it("shows an undone change as undone, with no Undo", () => {
    renderUndo({ ...call, undone: true }, vi.fn());

    expect(screen.getByText("ai.chat.settings-change.undone")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

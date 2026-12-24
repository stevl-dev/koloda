import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import * as React from "react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensureAssistantPersistenceHost, resetAssistantEngineForTests } from "../runs/assistant-persistence-host";
import { makeConversation, makeRun, messagePair } from "../state/assistant-conversation.fixtures";
import { conversationsAtom, pendingSaveByConversationAtom } from "../state/conversation-store";
import { toPersistedState } from "./conversation-persistence";
import { useConversationRestore } from "./use-conversation-restore";

type StoredRow = { id: string; title: null; state: unknown };

// WHY: The backends resolve null for an id with no row (deleted elsewhere,
// stale localStorage pointer, DB reset) — never an error.
function buildQueries(row: StoredRow | null): Queries {
  return {
    getConversationQuery: (id: string) => ({
      queryKey: queryKeys.conversations.detail(id),
      queryFn: async () => row,
    }),
  } as unknown as Queries;
}

function createTestWrapper(row: StoredRow | null = null) {
  const store = createStore();
  store.set(queriesAtom, buildQueries(row));
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return {
    store,
    queryClient,
    Wrapper: function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    },
  };
}

type RestoreProbeProps = { conversationId: string };

// WHY: Renders the hook output only. The probe must NOT subscribe to
// conversationsAtom itself: the production chat does not, and an extra
// subscription would schedule the re-render whose absence is the bug.
function RestoreProbe({ conversationId }: RestoreProbeProps) {
  const { isRestoring, isDeleted } = useConversationRestore({ conversationId });
  return (
    <>
      <div data-testid="restoring">{String(isRestoring)}</div>
      <div data-testid="deleted">{String(isDeleted)}</div>
    </>
  );
}

describe("useConversationRestore", () => {
  beforeEach(() => {
    resetAssistantEngineForTests();
  });

  afterEach(() => {
    // WHY: the library's online state is shared by every test file of this worker.
    onlineManager.setOnline(true);
    resetAssistantEngineForTests();
  });

  it("upserts a fresh conversation when the stored id has no row and leaves the restoring state", async () => {
    const { store, Wrapper } = createTestWrapper();
    render(
      <React.StrictMode>
        <RestoreProbe conversationId="gone" />
      </React.StrictMode>,
      { wrapper: Wrapper },
    );

    expect(screen.getByTestId("restoring").textContent).toBe("true");

    await waitFor(() => expect(screen.getByTestId("restoring").textContent).toBe("false"));

    const restored = store.get(conversationsAtom)["gone"];
    expect(restored?.id).toBe("gone");
    expect(restored?.messages).toHaveLength(0);
  });

  it("reports an id deleted earlier in the session instead of restoring a fresh conversation under it", async () => {
    const { store, queryClient, Wrapper } = createTestWrapper();
    const deletion = await ensureAssistantPersistenceHost(store).beginDelete("deleted");
    deletion.commit();

    render(<RestoreProbe conversationId="deleted" />, { wrapper: Wrapper });

    await waitFor(() => expect(screen.getByTestId("deleted").textContent).toBe("true"));
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.conversations.detail("deleted"))?.status).toBe("success"),
    );
    expect(screen.getByTestId("restoring").textContent).toBe("true");
    expect(store.get(conversationsAtom)["deleted"]).toBeUndefined();
    expect(store.get(pendingSaveByConversationAtom)["deleted"]).toBeUndefined();
  });

  it("waits for a read that is held back instead of opening a fresh conversation over the stored one", async () => {
    const stored = makeConversation("stored", {
      runs: { r1: makeRun("r1", "success") },
      messages: messagePair("r1", "Explain isotopes", "Atoms with the same number of protons."),
    });
    const state: unknown = JSON.parse(JSON.stringify(toPersistedState(stored)));
    const { store, Wrapper } = createTestWrapper({ id: "stored", title: null, state });

    // WHY: the wrapper's client keeps the library's default `networkMode`, which holds reads back while offline.
    onlineManager.setOnline(false);
    render(<RestoreProbe conversationId="stored" />, { wrapper: Wrapper });

    expect(screen.getByTestId("restoring").textContent).toBe("true");
    expect(store.get(conversationsAtom)["stored"]).toBeUndefined();
    expect(store.get(pendingSaveByConversationAtom)["stored"]).toBeUndefined();

    act(() => onlineManager.setOnline(true));

    await waitFor(() => expect(screen.getByTestId("restoring").textContent).toBe("false"));
    expect(store.get(conversationsAtom)["stored"]?.messages).toHaveLength(2);
  });
});

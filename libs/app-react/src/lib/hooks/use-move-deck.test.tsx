import { AppError } from "@koloda/app";
import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { useMoveDeck } from "./use-move-deck";

const DECK = {
  id: "deck",
  title: "Spanish",
  notes: "verbs",
  description: "by the author",
  algorithmId: "fsrs",
  templateId: "basic",
};

function setup(readDeck: () => Promise<typeof DECK | null>, cachedDeck?: typeof DECK) {
  const updateDeck = vi.fn(async () => DECK);
  const queries = {
    getDeckQuery: (id: string) => ({ queryKey: queryKeys.decks.detail(id), queryFn: readDeck }),
    updateDeckMutation: () => ({ mutationFn: updateDeck }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  // WHY: the stale time of the apps' client; at 0 a cached deck is always read again, and the test proves nothing.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  if (cachedDeck) queryClient.setQueryData(queryKeys.decks.detail(cachedDeck.id), cachedDeck);

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </QueryClientProvider>
    );
  }

  const { result } = renderHook(() => useMoveDeck(), { wrapper: Wrapper });
  return { result, updateDeck };
}

describe("useMoveDeck", () => {
  it("saves the move with the deck's other values as read just before it, not as cached", async () => {
    const changedElsewhere = { ...DECK, title: "Castilian", algorithmId: "simple" };
    const { result, updateDeck } = setup(async () => changedElsewhere, DECK);

    act(() => result.current.mutate({ id: "deck", parentId: "languages" }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(updateDeck).toHaveBeenCalledWith(
      {
        id: "deck",
        values: {
          title: "Castilian",
          notes: "verbs",
          description: "by the author",
          algorithmId: "simple",
          templateId: "basic",
          parentId: "languages",
        },
      },
      expect.anything(),
    );
  });

  it("fails the move with the read's error when the fresh read fails, and saves nothing", async () => {
    const failure = new AppError("db.get", "disk I/O error");
    const { result, updateDeck } = setup(async () => {
      throw failure;
    });

    act(() => result.current.mutate({ id: "deck", parentId: "languages" }));

    await waitFor(() => expect(result.current.error).toBe(failure));
    expect(updateDeck).not.toHaveBeenCalled();
  });

  it("fails the move as not found when the deck is gone", async () => {
    const { result, updateDeck } = setup(async () => null);

    act(() => result.current.mutate({ id: "deck", parentId: "languages" }));

    await waitFor(() => expect(result.current.error).toMatchObject({ code: "not-found.decks.update.deck" }));
    expect(updateDeck).not.toHaveBeenCalled();
  });
});

import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { DeckSubtreeTotals } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient, testId } from "../../test/test-helpers";
import { DeleteDeck } from "./delete-deck";

// WHY: the shared macro mock drops a plural's count; this one keeps it, so a test can see what the question counts.
vi.mock("@lingui/core/macro", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  plural: (count: number, forms: { other: string }) => `${forms.other} ${count}`,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

i18n.loadAndActivate({ locale: "en", messages: {} });

function setup(readTotals: () => Promise<DeckSubtreeTotals>) {
  const id = testId(1);
  const queries = {
    getDeckSubtreeTotalsQuery: (deckId: string) => ({
      queryKey: queryKeys.decks.subtreeTotals(deckId),
      queryFn: readTotals,
    }),
    deleteDeckMutation: () => ({ mutationFn: vi.fn(async () => undefined) }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  const queryClient = createQueryClient();

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <DeleteDeck id={id} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "delete-deck.trigger" }));
  return { queryClient };
}

describe("DeleteDeck", () => {
  it("counts the deck's cards when it has no subdecks", async () => {
    setup(async () => ({ decks: 1, cards: 3 }));

    expect(await screen.findByText("delete-deck.message 3")).toBeTruthy();
  });

  it("counts the subdecks and every card below the deck", async () => {
    setup(async () => ({ decks: 3, cards: 7 }));

    expect(await screen.findByText("delete-deck.message-subtree 2 7")).toBeTruthy();
  });

  // WHY: a tag no entry carries any more leaves the library (ENTRIES.md §Tags).
  it("refreshes the tag library after the delete", async () => {
    const { queryClient } = setup(async () => ({ decks: 1, cards: 3 }));
    queryClient.setQueryData(queryKeys.tags.all(), ["verbs"]);
    await screen.findByText("delete-deck.message 3");

    fireEvent.click(screen.getByRole("button", { name: "delete-deck.confirm" }));

    await waitFor(() => expect(queryClient.getQueryState(queryKeys.tags.all())?.isInvalidated).toBe(true));
  });

  it("cannot be confirmed until the totals load, and asks nothing before", async () => {
    let resolve: (totals: DeckSubtreeTotals) => void = () => {};
    setup(() => new Promise((done) => (resolve = done)));
    const confirm = screen.getByRole("button", { name: "delete-deck.confirm" });

    expect(confirm).toHaveProperty("disabled", true);
    expect(screen.queryByText(/delete-deck\.message/)).toBeNull();

    resolve({ decks: 3, cards: 7 });

    expect(await screen.findByText("delete-deck.message-subtree 2 7")).toBeTruthy();
    expect(confirm).toHaveProperty("disabled", false);
  });

  it("shows a failed totals read and cannot be confirmed", async () => {
    setup(async () => {
      throw new Error("disk I/O error");
    });

    expect(await screen.findByText("db.get")).toBeTruthy();
    expect(screen.queryByText(/delete-deck\.message/)).toBeNull();
    expect(screen.getByRole("button", { name: "delete-deck.confirm" })).toHaveProperty("disabled", true);
  });
});

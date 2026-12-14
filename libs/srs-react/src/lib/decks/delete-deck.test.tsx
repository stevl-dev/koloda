import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { DeckSubtreeTotals } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient, testId } from "../../test/test-helpers";
import { DeleteDeck } from "./delete-deck";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

i18n.loadAndActivate({ locale: "en", messages: {} });

function setup(totals: DeckSubtreeTotals) {
  const id = testId(1);
  const queries = {
    getDeckSubtreeTotalsQuery: (deckId: string) => ({
      queryKey: queryKeys.decks.subtreeTotals(deckId),
      queryFn: async () => totals,
    }),
    deleteDeckMutation: () => ({ mutationFn: vi.fn(async () => undefined) }),
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <DeleteDeck id={id} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "delete-deck.trigger" }));
}

describe("DeleteDeck", () => {
  it("counts the deck's cards when it has no subdecks", async () => {
    setup({ decks: 1, cards: 3 });

    expect(await screen.findByText("delete-deck.message")).toBeTruthy();
  });

  it("counts the subdecks and every card below the deck", async () => {
    setup({ decks: 3, cards: 7 });

    expect(await screen.findByText("delete-deck.message-subtree 2 7")).toBeTruthy();
  });
});

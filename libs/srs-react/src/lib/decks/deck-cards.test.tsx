import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { MotionGlobalConfig } from "motion/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDeck, createQueryClient, testId } from "../../test/test-helpers";
import { cardsViewAtom } from "../cards/cards-view-toggle";
import { DeckCards } from "./deck-cards";

// The views and the add dialog do not take part in choosing which view shows.
vi.mock("../cards/cards-stack", () => ({
  CardsStack: ({ withSubdecks }: { withSubdecks: boolean }) => <p>stack view{withSubdecks && " with subdecks"}</p>,
}));
vi.mock("../cards/cards-table", () => ({
  CardsTable: ({ withSubdecks }: { withSubdecks: boolean }) => <p>table view{withSubdecks && " with subdecks"}</p>,
}));
vi.mock("../cards/add-card", () => ({ AddCard: () => null }));

i18n.loadAndActivate({ locale: "en", messages: {} });

// WORKAROUND: jsdom lacks getAnimations; react-aria's SharedElementTransition under the toggle group
// calls it when the selection moves.
if (!Element.prototype.getAnimations) {
  Element.prototype.getAnimations = () => [];
}

function stubMatchMedia() {
  let isNarrow = false;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    get matches() {
      return !isNarrow;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));

  return (value: boolean) =>
    act(() => {
      isNarrow = value;
      listeners.forEach((listener) => listener());
    });
}

describe("DeckCards", () => {
  it("forces the stack on narrow screens and restores the chosen view when widened", async () => {
    const setNarrow = stubMatchMedia();
    const deck = createDeck();
    const store = createStore();
    store.set(queriesAtom, {
      getDeckQuery: (id: string) => ({ queryKey: queryKeys.decks.detail(id), queryFn: async () => deck }),
      getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => [deck] }),
      getCardsQuery: (params: { deckId: string }) => ({
        queryKey: queryKeys.cards.deck(params),
        queryFn: async () => [],
      }),
    } as unknown as Queries);
    store.set(cardsViewAtom, "table");

    render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={createQueryClient()}>
          <JotaiProvider store={store}>
            <DeckCards deckId={deck.id} />
          </JotaiProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    expect(await screen.findByText("table view")).toBeTruthy();

    await setNarrow(true);
    expect(await screen.findByText("stack view")).toBeTruthy();

    await setNarrow(false);
    expect(await screen.findByText("table view")).toBeTruthy();
    expect(store.get(cardsViewAtom)).toBe("table");
  });

  describe("a deck with subdecks", () => {
    const PARENT = createDeck({ id: testId(1), title: "Languages" });
    const CHILD = createDeck({ id: testId(2), title: "Spanish", parentId: PARENT.id });

    // WHY: a scope change swaps the list for the loader and back; jsdom never finishes the exit animations between.
    beforeAll(() => {
      MotionGlobalConfig.skipAnimations = true;
    });
    afterAll(() => {
      MotionGlobalConfig.skipAnimations = false;
    });

    function renderParent(deck = PARENT) {
      stubMatchMedia();
      const readCards = vi.fn(async (_params: { deckId: string; withSubdecks?: boolean }) => []);
      const store = createStore();
      store.set(queriesAtom, {
        getDeckQuery: (id: string) => ({
          queryKey: queryKeys.decks.detail(id),
          queryFn: async () => [PARENT, CHILD].find((other) => other.id === id),
        }),
        getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => [PARENT, CHILD] }),
        getCardsQuery: (params: { deckId: string; withSubdecks?: boolean }) => ({
          queryKey: queryKeys.cards.deck(params),
          queryFn: () => readCards(params),
        }),
      } as unknown as Queries);
      store.set(cardsViewAtom, "table");
      render(
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={createQueryClient()}>
            <JotaiProvider store={store}>
              <DeckCards deckId={deck.id} />
            </JotaiProvider>
          </QueryClientProvider>
        </I18nProvider>,
      );
      return readCards;
    }

    it("shows the deck's own cards by default", async () => {
      const readCards = renderParent();

      expect(await screen.findByText("table view")).toBeTruthy();
      const scopes = await screen.findByRole("radiogroup", { name: "cards.scope.label" });
      expect(within(scopes).getByRole("radio", { name: "cards.scope.deck" }).getAttribute("aria-checked")).toBe("true");
      expect(readCards).toHaveBeenLastCalledWith({ deckId: PARENT.id });
    });

    it("shows the cards of its subdecks too when the user chooses so", async () => {
      const readCards = renderParent();
      const scopes = await screen.findByRole("radiogroup", { name: "cards.scope.label" });

      fireEvent.click(within(scopes).getByRole("radio", { name: "cards.scope.subtree" }));

      expect(await screen.findByText("table view with subdecks")).toBeTruthy();
      expect(readCards).toHaveBeenLastCalledWith({ deckId: PARENT.id, withSubdecks: true });
    });

    it("offers no choice on a deck without subdecks", async () => {
      renderParent(CHILD);

      expect(await screen.findByText("table view")).toBeTruthy();
      expect(screen.queryByRole("radiogroup", { name: "cards.scope.label" })).toBeNull();
    });
  });
});

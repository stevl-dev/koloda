import { langAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { Deck, UpdateDeckData } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { createAlgorithm, createDeck, createQueryClient, createTemplate, testId } from "../../test/test-helpers";
import { DeckDetails } from "./deck-details";

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => () => {},
}));

// WHY: the form timestamps use the `Trans` macro, which the test config does not compile.
vi.mock("@lingui/react/macro", () => ({ Trans: ({ children }: PropsWithChildren) => <>{children}</> }));

i18n.loadAndActivate({ locale: "en", messages: {} });

const ALGORITHM = createAlgorithm({ id: testId(1) });
const TEMPLATE = createTemplate({ id: testId(2) });
const base = { algorithmId: ALGORITHM.id, templateId: TEMPLATE.id };
const LANGUAGES = createDeck({ ...base, id: testId(11), title: "Languages" });
const MUSIC = createDeck({ ...base, id: testId(12), title: "Music" });
const ROMANCE = createDeck({ ...base, id: testId(13), title: "Romance", parentId: LANGUAGES.id });
const SPANISH = createDeck({ ...base, id: testId(14), title: "Spanish", parentId: ROMANCE.id });
const DECKS = [LANGUAGES, MUSIC, ROMANCE, SPANISH];

function renderDetails(deck: Deck) {
  const updateDeck = vi.fn(async ({ id, values }: UpdateDeckData) => ({ ...deck, ...values, id }));
  const queries = {
    getSettingsQuery: (name: "hotkeys") => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getDeckQuery: (id: string) => ({ queryKey: queryKeys.decks.detail(id), queryFn: async () => deck }),
    getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => DECKS }),
    getDeckSubtreeTotalsQuery: (id: string) => ({
      queryKey: queryKeys.decks.subtreeTotals(id),
      queryFn: async () => ({ decks: 1, cards: 0 }),
    }),
    getAlgorithmsQuery: () => ({ queryKey: queryKeys.algorithms.all(), queryFn: async () => [ALGORITHM] }),
    getTemplatesQuery: () => ({ queryKey: queryKeys.templates.all(), queryFn: async () => [TEMPLATE] }),
    updateDeckMutation: () => ({ mutationFn: updateDeck }),
    deleteDeckMutation: () => ({ mutationFn: async () => undefined }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(langAtom, "en");
  // WHY: the route loads the deck before the form mounts.
  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.decks.detail(deck.id), deck);
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>
          <DeckDetails id={deck.id} />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  return { queryClient, updateDeck };
}

const parentButton = () => screen.findByRole("button", { name: /deck-parent-picker.label/ });

async function openParents() {
  fireEvent.click(await parentButton());
  return within(screen.getByRole("listbox")).getAllByRole("option");
}

describe("DeckDetails parent", () => {
  it("leaves the deck itself and every deck below it out of the parents", async () => {
    renderDetails(ROMANCE);

    const options = await openParents();

    expect(options.map((option) => option.textContent)).toEqual(["deck-parent-picker.top-level", "Languages", "Music"]);
  });

  it("shows the deck's parent, or the top level", async () => {
    renderDetails(ROMANCE);
    expect((await parentButton()).textContent).toContain("Languages");
  });

  it("moves the deck to the parent the user picks, or to the top level", async () => {
    for (const [choice, parentId] of [
      ["Music", MUSIC.id],
      ["deck-parent-picker.top-level", null],
    ] as const) {
      const { updateDeck } = renderDetails(ROMANCE);
      const options = await openParents();
      fireEvent.click(options.find((option) => option.textContent === choice)!);

      fireEvent.submit(document.querySelector("form")!);

      await waitFor(() => expect(updateDeck).toHaveBeenCalledTimes(1));
      expect(updateDeck.mock.calls[0][0].values.parentId).toBe(parentId);
      cleanup();
    }
  });

  it("shows a move synced from another device while the picker is untouched", async () => {
    const { queryClient } = renderDetails(SPANISH);
    expect((await parentButton()).textContent).toContain("Romance");

    act(() => {
      queryClient.setQueryData(queryKeys.decks.detail(SPANISH.id), { ...SPANISH, parentId: MUSIC.id });
    });

    await waitFor(async () => expect((await parentButton()).textContent).toContain("Music"));
  });
});

import type { Card } from "@koloda/srs";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useState } from "react";
import { Text, View } from "react-native";
import DeckRoute from "../app/deck/[id]/index";
import CardFiltersRoute from "../app/deck/[id]/filters";
import { card, DECK, DECK_ID, queryProviders, renderWithQueries, returning, template } from "../test/cards";
import { CardFiltersScreen, cardMatchesFilters, NO_CARD_FILTERS } from "./card-filters";
import { DeckCards } from "./deck-cards";

const OTHER_TEMPLATE_ID = "01900000-0000-7000-8000-000000000202";
const NOW = new Date("2026-03-01T12:00:00.000Z");

describe("cardMatchesFilters", () => {
  const review = { ...card("c1", "a", "b"), state: 2, dueAt: new Date("2026-02-01T00:00:00.000Z") } as unknown as Card;

  it.each([
    { case: "no filter", filters: {}, isMatch: true },
    { case: "any of the chosen states", filters: { states: [1, 2] }, isMatch: true },
    { case: "none of the chosen states", filters: { states: [0, 1] }, isMatch: false },
    { case: "its template among those chosen", filters: { templateIds: [DECK.templateId] }, isMatch: true },
    { case: "another template only", filters: { templateIds: [OTHER_TEMPLATE_ID] }, isMatch: false },
    {
      case: "a matching state but the wrong due status",
      filters: { states: [2], due: { isOverdue: false, isNotDue: true } },
      isMatch: false,
    },
    {
      case: "every group matching",
      filters: { states: [2], due: { isOverdue: true, isNotDue: false }, templateIds: [DECK.templateId] },
      isMatch: true,
    },
  ])("matches an overdue review card for $case: $isMatch", ({ filters, isMatch }) => {
    expect(cardMatchesFilters(review, { ...NO_CARD_FILTERS, ...filters }, NOW)).toBe(isMatch);
  });
});

// WHY: the list and the filter screen are two routes that share one deck's filters; this host shows both at once.
function ListWithFilters() {
  const [selection, setSelection] = useState<Card["id"][] | null>(null);
  return (
    <>
      <View testID="filters">
        <CardFiltersScreen deckId={DECK_ID} />
      </View>
      <DeckCards
        deck={DECK}
        onOpenCard={jest.fn()}
        onAdd={jest.fn()}
        onOpenFilters={jest.fn()}
        selection={selection}
        onSelectionChange={setSelection}
      />
    </>
  );
}

const CARDS = [
  card("c1", "Paris", "France"),
  card("c2", "Berlin", "Germany", { state: 2, dueAt: "2026-02-01T10:00:00.000Z" }),
  card("c3", "Rome", "Italy", { state: 1, dueAt: "2999-01-01T10:00:00.000Z" }),
  card("c4", "Madrid", "Spain", { templateId: OTHER_TEMPLATE_ID }),
];

function getTemplate(args: string) {
  const { id } = JSON.parse(args) as { id: string };
  return Promise.resolve(
    JSON.stringify(id === OTHER_TEMPLATE_ID ? template({ id: OTHER_TEMPLATE_ID, title: "Cities" }) : template()),
  );
}

async function renderList(cards: unknown[] = CARDS) {
  await renderWithQueries(<ListWithFilters />, { getCards: returning(cards), getTemplate });
  await screen.findByText("Paris");
}

function choose(name: string) {
  return fireEvent.press(within(screen.getByTestId("filters")).getByRole("checkbox", { name }));
}

describe("Filtering a deck's cards", () => {
  it("shows the cards in any chosen state, and every card with none chosen", async () => {
    await renderList();

    await choose("Review");
    await choose("Learning");
    expect(screen.queryByText("Paris")).toBeNull();
    expect(screen.getByText("Berlin")).toBeTruthy();
    expect(screen.getByText("Rome")).toBeTruthy();

    await choose("Review");
    await choose("Learning");
    expect(screen.getByText("Paris")).toBeTruthy();
  });

  it("shows overdue or not yet due cards, an untouched card counting as not yet due", async () => {
    await renderList();

    await choose("Overdue");
    expect(screen.getByText("Berlin")).toBeTruthy();
    expect(screen.queryByText("Rome")).toBeNull();
    expect(screen.queryByText("Paris")).toBeNull();

    await choose("Overdue");
    await choose("Not yet due");
    expect(screen.queryByText("Berlin")).toBeNull();
    expect(screen.getByText("Rome")).toBeTruthy();
    expect(screen.getByText("Paris")).toBeTruthy();
  });

  it("shows suspended cards, or the others", async () => {
    await renderList([card("c1", "Paris", "France", { isSuspended: true }), card("c2", "Berlin", "Germany")]);

    await choose("Suspended");
    expect(screen.getByText("Paris")).toBeTruthy();
    expect(screen.queryByText("Berlin")).toBeNull();

    await choose("Suspended");
    await choose("Not suspended");
    expect(screen.queryByText("Paris")).toBeNull();
    expect(screen.getByText("Berlin")).toBeTruthy();
  });

  it("filters by template when the deck's cards use more than one", async () => {
    await renderList();

    await choose("Cities");
    expect(screen.getByText("Madrid")).toBeTruthy();
    expect(screen.queryByText("Paris")).toBeNull();
  });

  it("names each card's layout and filters by it when the template has several layouts", async () => {
    const BACKWARD = "01900000-0000-7000-8000-0000000000a2";
    const twoLayouts = () => {
      const base = template();
      const first = { ...base.content.layouts[0]!, title: "Forward" };
      return template({
        content: { ...base.content, layouts: [first, { ...first, id: BACKWARD, title: "Backward" }] },
      } as Parameters<typeof template>[0]);
    };
    await renderWithQueries(<ListWithFilters />, {
      getCards: returning([card("c1", "Paris", "France"), card("c2", "Rome", "Italy", { layoutId: BACKWARD })]),
      getTemplate: () => Promise.resolve(JSON.stringify(twoLayouts())),
    });
    await screen.findByText("Paris");
    expect(screen.getAllByText("Backward").length).toBeGreaterThan(0);

    await choose("Backward");
    expect(screen.queryByText("Paris")).toBeNull();
    expect(screen.getByText("Rome")).toBeTruthy();
  });

  it("offers no layout filter while every template has one layout", async () => {
    await renderList();

    expect(within(screen.getByTestId("filters")).queryByText("Layout")).toBeNull();
  });

  it("offers no template filter while the deck's cards use one template", async () => {
    await renderList(CARDS.slice(0, 3));

    expect(within(screen.getByTestId("filters")).queryByRole("checkbox", { name: "Vocabulary" })).toBeNull();
  });

  it("applies the filters and the search together, and says when nothing matches", async () => {
    await renderList();

    await choose("Review");
    await choose("Overdue");
    await fireEvent.changeText(screen.getByLabelText("Search cards"), "berlin");
    expect(screen.getByText("Berlin")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Search cards"), "rome");
    expect(screen.getByText("No cards match.")).toBeTruthy();
  });

  it("sorts the list by the chosen key and direction, counting the sort on the button", async () => {
    await renderList();
    const rows = () => screen.getAllByText(/^(Paris|Berlin|Rome|Madrid)$/).map((node) => node.props.children);

    await fireEvent.press(within(screen.getByTestId("filters")).getByRole("radio", { name: "Front" }));
    expect(rows()).toEqual(["Berlin", "Madrid", "Paris", "Rome"]);
    expect(screen.getByRole("button", { name: "Filter and sort (1)" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("radio", { name: "Descending" }));
    expect(rows()).toEqual(["Rome", "Paris", "Madrid", "Berlin"]);

    await fireEvent.press(screen.getByRole("radio", { name: "Default order" }));
    expect(rows()).toEqual(["Paris", "Berlin", "Rome", "Madrid"]);
    expect(screen.queryByRole("radio", { name: "Descending" })).toBeNull();
  });

  it("counts the chosen filters on the button, and Reset clears them", async () => {
    await renderList();
    expect(screen.getByRole("button", { name: "Filter and sort" })).toBeTruthy();

    await choose("Review");
    await choose("Overdue");
    await fireEvent.press(within(screen.getByTestId("filters")).getByRole("radio", { name: "State" }));
    expect(screen.getByRole("button", { name: "Filter and sort (3)" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("radio", { name: "Default order" }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole("button", { name: "Filter and sort" })).toBeTruthy();
    expect(screen.getByText("Paris")).toBeTruthy();
    expect(screen.getByText("Rome")).toBeTruthy();
  });
});

describe("The filters and sort of an open deck", () => {
  it("last with the sort after going back from the filter screen, and clear once the deck closes", async () => {
    const { Providers } = queryProviders({
      getCards: returning(CARDS),
      getTemplate,
      getDecks: returning([{ ...DECK, createdAt: "2026-01-01T00:00:00.000Z" }]),
    });
    await renderRouter(
      {
        _layout: () => <Stack />,
        index: () => <Text>Decks</Text>,
        "deck/[id]/index": DeckRoute,
        "deck/[id]/filters": CardFiltersRoute,
      },
      { initialUrl: "/", wrapper: Providers },
    );
    await act(() => router.push(`/deck/${DECK_ID}`));
    await fireEvent.press(await screen.findByRole("button", { name: "Filter and sort" }));
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Overdue" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Due" }));

    await act(() => router.back());
    expect(await screen.findByRole("button", { name: "Filter and sort (2)" })).toBeTruthy();
    expect(screen.queryByText("Paris")).toBeNull();

    await act(() => router.back());
    await act(() => router.push(`/deck/${DECK_ID}`));
    expect(await screen.findByRole("button", { name: "Filter and sort" })).toBeTruthy();
    expect(screen.getByText("Paris")).toBeTruthy();
  });
});

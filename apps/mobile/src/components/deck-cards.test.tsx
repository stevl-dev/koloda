import type { Card } from "@koloda/srs";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useState } from "react";
import { Alert } from "react-native";
import DeckRoute from "../app/deck/[id]/index";
import { card, DECK, DECK_ID, queryProviders, renderWithQueries, returning, template } from "../test/cards";
import { DeckCards } from "./deck-cards";

type DeckCardsHostProps = {
  onOpenCard?: (cardId: Card["id"]) => void;
  onAdd?: () => void;
};

// WHY: the route owns the selection; this host holds it as the route does.
function DeckCardsHost({ onOpenCard = jest.fn(), onAdd = jest.fn() }: DeckCardsHostProps) {
  const [selection, setSelection] = useState<Card["id"][] | null>(null);
  return (
    <DeckCards
      deck={DECK}
      onOpenCard={onOpenCard}
      onAdd={onAdd}
      onOpenFilters={jest.fn()}
      selection={selection}
      onSelectionChange={setSelection}
    />
  );
}

describe("DeckCards", () => {
  it("shows each card's first two fields as plain text with an image as a symbol, with its state and, once graded, its due time", async () => {
    const cards = [
      card("c1", `# Capital\n\n**Paris** ![map](attachment:${"ab".repeat(32)})`, "**not** markdown"),
      card("c2", "Berlin", "Germany", { state: 2, dueAt: "2026-02-01T10:00:00.000Z" }),
    ];
    const getCards = returning(cards);
    await renderWithQueries(<DeckCardsHost />, {
      getCards,
      getTemplate: returning(template()),
    });

    expect(await screen.findByText("Capital Paris 🖼️")).toBeTruthy();
    expect(JSON.parse(getCards.mock.calls[0][0] as string)).toEqual({ deckId: DECK_ID });
    expect(screen.getByText("**not** markdown")).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    expect(screen.getByText("Review")).toBeTruthy();
    expect(screen.getAllByText(/^Due /)).toHaveLength(1);
  });

  it("shows each media file as a symbol of its kind, and one with no row yet as an image", async () => {
    const [audio, video, missing] = ["a", "b", "c"].map((char) => char.repeat(64));
    const row = (id: string, mime: string) => ({
      id,
      mime,
      size: 1,
      width: null,
      height: null,
      createdAt: "2026-11-01T00:00:00.000Z",
    });
    const getAttachments = returning([row(audio, "audio/mpeg"), row(video, "video/mp4")]);
    await renderWithQueries(<DeckCardsHost />, {
      getCards: returning([
        card("c1", `Listen ![a song](attachment:${audio}) watch ![a clip](attachment:${video})`, "Front"),
        card("c2", `Later ![soon](attachment:${missing})`, "Back"),
      ]),
      getTemplate: returning(template()),
      getAttachments,
    });

    expect(await screen.findByText("Listen 🔊 watch 🎬")).toBeTruthy();
    expect(screen.getByText("Later 🖼️")).toBeTruthy();
    expect(getAttachments).toHaveBeenCalledTimes(1);
    expect(JSON.parse(getAttachments.mock.calls[0][0] as string)).toEqual({ ids: [audio, video, missing] });
  });

  it("says when the deck has no cards", async () => {
    await renderWithQueries(<DeckCardsHost />, {
      getCards: returning([]),
      getTemplate: returning(template()),
    });

    expect(await screen.findByText("No cards in this deck yet.")).toBeTruthy();
  });

  describe("search", () => {
    const cards = [
      card("c1", "# Capital\n\n**Paris**", "France"),
      card("c2", "Berlin", "**Germany**", { state: 2, dueAt: "2026-02-01T10:00:00.000Z" }),
      card("c3", "Rome", "Italy", { state: 1, dueAt: "2026-02-01T10:00:00.000Z" }),
    ];

    async function renderSearchable() {
      await renderWithQueries(<DeckCardsHost />, {
        getCards: returning(cards),
        getTemplate: returning(template()),
      });
      await screen.findByText("Capital Paris");
    }

    it("finds a markdown field by the text it shows, not by its marks, ignoring case", async () => {
      await renderSearchable();

      await fireEvent.changeText(screen.getByLabelText("Search cards"), "capital PARIS");
      expect(screen.getByText("Capital Paris")).toBeTruthy();
      expect(screen.queryByText("Berlin")).toBeNull();

      await fireEvent.changeText(screen.getByLabelText("Search cards"), "**");
      expect(screen.getByText("**Germany**")).toBeTruthy();
      expect(screen.queryByText("Capital Paris")).toBeNull();
      expect(screen.queryByText("Rome")).toBeNull();
    });
  });

  it("offers no Add when the deck's template is missing, and says why", async () => {
    const onAdd = jest.fn();
    await renderWithQueries(<DeckCardsHost onAdd={onAdd} />, {
      getCards: returning([]),
      getTemplate: returning(null),
    });

    expect(await screen.findByText("This deck's template is missing, so no card can be added to it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add a card" })).toBeNull();
  });

  describe("selecting and deleting cards", () => {
    const cards = [card("c1", "Paris", "France"), card("c2", "Berlin", "Germany"), card("c3", "Rome", "Italy")];

    async function renderSelectable(overrides = {}) {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      const onOpenCard = jest.fn();
      await renderWithQueries(<DeckCardsHost onOpenCard={onOpenCard} />, {
        getCards: returning(cards),
        getTemplate: returning(template()),
        ...overrides,
      });
      await screen.findByText("Paris");
      return { alert, onOpenCard };
    }

    function confirm(alert: jest.SpyInstance, choice = "Delete cards") {
      const buttons: { text: string; onPress?: () => void }[] = alert.mock.lastCall[2];
      return act(() => buttons.find(({ text }) => text === choice)!.onPress?.());
    }

    afterEach(() => jest.restoreAllMocks());

    it("starts selecting on a long press, then toggles cards with taps instead of opening them", async () => {
      const { onOpenCard } = await renderSelectable();

      await fireEvent(screen.getByText("Paris"), "longPress");
      expect(screen.getByText("Selected: 1")).toBeTruthy();
      await fireEvent.press(screen.getByText("Berlin"));
      await fireEvent.press(screen.getByText("Paris"));
      expect(screen.getByText("Selected: 1")).toBeTruthy();
      expect(onOpenCard).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
      await fireEvent.press(screen.getByText("Berlin"));
      expect(onOpenCard).toHaveBeenCalledWith("c2");
    });

    it("counts and deletes only the selected cards the search shows, keeping the hidden ones selected", async () => {
      const deleteEntries = jest.fn((_data: string) => Promise.resolve());
      const { alert } = await renderSelectable({ deleteEntries });

      await fireEvent(screen.getByText("Paris"), "longPress");
      await fireEvent.press(screen.getByText("Berlin"));
      await fireEvent.changeText(screen.getByLabelText("Search cards"), "berlin");
      expect(screen.getByText("Selected: 1")).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText("Search cards"), "rome");
      expect(screen.getByText("Selected: 0")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Delete" }).props.accessibilityState.disabled).toBe(true);

      await fireEvent.changeText(screen.getByLabelText("Search cards"), "");
      expect(screen.getByText("Selected: 2")).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Search cards"), "berlin");
      await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      expect(deleteEntries).not.toHaveBeenCalled();
      await confirm(alert);

      await waitFor(() => expect(deleteEntries).toHaveBeenCalled());
      expect(JSON.parse(deleteEntries.mock.calls[0][0])).toEqual({ ids: ["c2"] });
      await waitFor(() => expect(screen.queryByText(/^Selected/)).toBeNull());
    });

    it("resets only the graded cards among the selected ones the search shows, after confirming their count", async () => {
      const resetCardsProgress = jest.fn((_data: string) => Promise.resolve());
      const graded = { state: 2, dueAt: "2026-02-01T10:00:00.000Z" };
      const { alert } = await renderSelectable({
        getCards: returning([
          card("c1", "Paris", "France", graded),
          card("c2", "Berlin", "Germany"),
          card("c3", "Bern", "Switzerland", graded),
          card("c4", "Rome", "Italy", graded),
        ]),
        resetCardsProgress,
      });

      await fireEvent(screen.getByText("Paris"), "longPress");
      await fireEvent.press(screen.getByText("Berlin"));
      expect(screen.getByRole("button", { name: "Reset progress" }).props.accessibilityState.disabled).toBe(false);
      await fireEvent.press(screen.getByText("Paris"));
      expect(screen.getByRole("button", { name: "Reset progress" }).props.accessibilityState.disabled).toBe(true);
      await fireEvent.press(screen.getByText("Paris"));
      await fireEvent.press(screen.getByText("Bern"));
      await fireEvent.press(screen.getByText("Rome"));
      await fireEvent.changeText(screen.getByLabelText("Search cards"), "ber");
      expect(screen.getByText("Selected: 2")).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Reset progress" }));
      expect(alert.mock.lastCall?.[0]).toBe("Reset progress on the graded cards among the selected (1)?");
      expect(resetCardsProgress).not.toHaveBeenCalled();
      await confirm(alert, "Reset progress");

      await waitFor(() => expect(resetCardsProgress).toHaveBeenCalled());
      expect(JSON.parse(resetCardsProgress.mock.calls[0][0])).toEqual({ ids: ["c3"] });
      await waitFor(() => expect(screen.queryByText(/^Selected/)).toBeNull());
    });

    it("sets the due date of the graded cards among the selected ones, then ends the selection", async () => {
      const setCardsDueDate = jest.fn((_data: string) => Promise.resolve());
      const graded = { state: 2, dueAt: "2026-02-01T10:00:00.000Z" };
      await renderSelectable({
        getCards: returning([card("c1", "Paris", "France", graded), card("c2", "Berlin", "Germany")]),
        getSettings: returning(null),
        setCardsDueDate,
      });

      await fireEvent(screen.getByText("Paris"), "longPress");
      await fireEvent.press(screen.getByText("Berlin"));
      await fireEvent.press(screen.getByRole("button", { name: "Set due date" }));
      const days = screen.getByLabelText("Days from today");
      await fireEvent.changeText(days, "10-3");
      expect(screen.getByRole("button", { name: "Set" }).props.accessibilityState.disabled).toBe(true);
      await fireEvent.changeText(days, "3-10");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Set" }).props.accessibilityState.disabled).toBe(false),
      );
      await fireEvent.press(screen.getByRole("button", { name: "Set" }));

      await waitFor(() => expect(setCardsDueDate).toHaveBeenCalled());
      const { cards } = JSON.parse(setCardsDueDate.mock.calls[0][0]) as { cards: { id: string }[] };
      expect(cards.map(({ id }) => id)).toEqual(["c1"]);
      await waitFor(() => expect(screen.queryByText(/^Selected/)).toBeNull());
    });

    it("suspends a mixed selection and keeps it", async () => {
      const setCardsSuspended = jest.fn((_data: string) => Promise.resolve());
      await renderSelectable({
        getCards: returning([card("c1", "Paris", "France", { isSuspended: true }), card("c2", "Berlin", "Germany")]),
        setCardsSuspended,
      });
      expect(screen.getAllByText("Suspended")).toHaveLength(1);

      await fireEvent(screen.getByText("Paris"), "longPress");
      expect(screen.getByRole("button", { name: "Unsuspend" })).toBeTruthy();
      await fireEvent.press(screen.getByText("Berlin"));
      await fireEvent.press(screen.getByRole("button", { name: "Suspend" }));

      await waitFor(() => expect(setCardsSuspended).toHaveBeenCalled());
      expect(JSON.parse(setCardsSuspended.mock.calls[0][0])).toEqual({ ids: ["c1", "c2"], isSuspended: true });
      expect(screen.getByText("Selected: 2")).toBeTruthy();
    });
  });

  it("says a deck opened by its id no longer exists once it was deleted", async () => {
    const { Providers } = queryProviders({ getDecks: returning([]) });

    await renderRouter(
      { _layout: () => <Stack />, "deck/[id]/index": DeckRoute },
      { initialUrl: `/deck/${DECK_ID}`, wrapper: Providers },
    );

    expect(await screen.findByText("This deck no longer exists.")).toBeTruthy();
  });
});

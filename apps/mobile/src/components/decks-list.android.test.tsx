import { act, fireEvent, screen } from "@testing-library/react-native";
import { DECK, renderWithQueries, returning } from "../test/cards";
import { DecksList } from "./decks-list";

describe("DecksList on Android", () => {
  it("opens the tapped deck, and offers a new one", async () => {
    const onOpenDeck = jest.fn();
    const onAdd = jest.fn();
    await renderWithQueries(<DecksList onOpenDeck={onOpenDeck} onAdd={onAdd} />, { getDecks: returning([DECK]) });

    await fireEvent.press(await screen.findByRole("link", { name: "Spanish" }));
    await fireEvent.press(screen.getByRole("button", { name: "New deck" }));

    expect(onOpenDeck).toHaveBeenCalledWith(DECK.id);
    expect(onAdd).toHaveBeenCalled();
  });

  it("offers a new deck in a library with none", async () => {
    await renderWithQueries(<DecksList onOpenDeck={jest.fn()} onAdd={jest.fn()} />, { getDecks: returning([]) });

    expect(await screen.findByText("No decks yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New deck" })).toBeTruthy();
  });

  it("loads a library with no decks again when it is pulled down", async () => {
    const getDecks = jest
      .fn()
      .mockImplementationOnce(returning([]))
      .mockImplementation(returning([DECK]));
    await renderWithQueries(<DecksList onOpenDeck={jest.fn()} onAdd={jest.fn()} />, { getDecks });
    await screen.findByText("No decks yet.");

    const [list] = screen.root!.queryAll((node) => node.type === "RCTScrollView");
    // WHY: Jest's stand-in for the refresh control takes no event, so the pull calls its handler.
    await act(() => list!.props.refreshControl.props.onRefresh());

    expect(await screen.findByRole("link", { name: "Spanish" })).toBeTruthy();
  });

  it("says the decks could not load, and loads them again on Try again", async () => {
    const getDecks = jest
      .fn()
      .mockRejectedValueOnce(new Error("locked"))
      .mockImplementation(returning([DECK]));
    await renderWithQueries(<DecksList onOpenDeck={jest.fn()} onAdd={jest.fn()} />, { getDecks });

    expect(await screen.findByText("The decks could not load.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("link", { name: "Spanish" })).toBeTruthy();
  });

  it("draws the bars of a list that loads only after half a second", async () => {
    jest.useFakeTimers();
    try {
      await renderWithQueries(<DecksList onOpenDeck={jest.fn()} onAdd={jest.fn()} />, {
        getDecks: () => new Promise<string>(() => {}),
      });
      const bars = () => screen.queryByTestId("skeleton", { includeHiddenElements: true });

      await act(() => jest.advanceTimersByTime(499));
      expect(bars()).toBeNull();
      await act(() => jest.advanceTimersByTime(1));
      expect(bars()).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});

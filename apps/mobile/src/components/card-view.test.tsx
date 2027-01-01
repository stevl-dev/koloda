import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { card, DECK_ID, renderWithQueries, returning, template } from "../test/cards";
import { CardView } from "./card-view";

const GRADED = card("c2", "**Berlin**", "Germany", {
  state: 2,
  dueAt: "2026-02-01T10:00:00.000Z",
  stability: 12.345,
  difficulty: 5.5,
  lapses: 3,
  updatedAt: "2026-01-05T00:00:00.000Z",
});

function review(id: string, rating: number, createdAt: string) {
  return { id, cardId: "c2", rating, state: 2, createdAt };
}

describe("CardView", () => {
  it("shows an untouched card's fields, a markdown one rendered, with its state and no scheduling", async () => {
    await renderWithQueries(
      <CardView deckId={DECK_ID} cardId="c1" onPreview={jest.fn()} onEdit={jest.fn()} onDeleted={jest.fn()} />,
      {
        getCards: returning([card("c1", "**Paris**", "*France*")]),
        getTemplate: returning(template()),
      },
    );

    expect(await screen.findByText("Paris")).toBeTruthy();
    expect(screen.getByText("*France*")).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    expect(screen.getByText("Created")).toBeTruthy();
    expect(screen.queryByText("Stability")).toBeNull();
    expect(screen.queryByText("Reviews")).toBeNull();
    expect(screen.queryByText("Updated")).toBeNull();
  });

  it("shows a graded card's scheduling numbers and its reviews, oldest first", async () => {
    const getReviews = returning([
      review("r1", 1, "2026-01-03T09:00:00.000Z"),
      review("r2", 3, "2026-01-04T09:00:00.000Z"),
    ]);
    await renderWithQueries(
      <CardView deckId={DECK_ID} cardId="c2" onPreview={jest.fn()} onEdit={jest.fn()} onDeleted={jest.fn()} />,
      {
        getCards: returning([GRADED]),
        getTemplate: returning(template()),
        getReviews,
      },
    );

    expect(await screen.findByText("Again")).toBeTruthy();
    expect(JSON.parse(getReviews.mock.calls[0][0] as string)).toEqual({
      cardId: "c2",
    });
    expect(screen.getByText("12.35")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("Due")).toBeTruthy();
    expect(screen.getByText("Updated")).toBeTruthy();
    const grades = screen.getAllByText(/^(Again|Good)$/).map((node) => node.props.children);
    expect(grades).toEqual(["Again", "Good"]);
  });

  it("names a due date set by hand in the history", async () => {
    await renderWithQueries(
      <CardView deckId={DECK_ID} cardId="c2" onPreview={jest.fn()} onEdit={jest.fn()} onDeleted={jest.fn()} />,
      {
        getCards: returning([GRADED]),
        getTemplate: returning(template()),
        getReviews: returning([
          { ...review("r1", 0, "2026-01-03T09:00:00.000Z"), isIgnored: true, dueAt: "2031-05-06T12:00:00.000Z" },
        ]),
      },
    );

    expect(await screen.findByText(/^Due date set to .*2031/)).toBeTruthy();
  });

  it("says so when the card is gone from its deck", async () => {
    await renderWithQueries(
      <CardView deckId={DECK_ID} cardId="c9" onPreview={jest.fn()} onEdit={jest.fn()} onDeleted={jest.fn()} />,
      {
        getCards: returning([GRADED]),
      },
    );

    expect(await screen.findByText("This card no longer exists.")).toBeTruthy();
  });

  describe("delete and reset", () => {
    async function renderActions(cardData: unknown, overrides = {}) {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      const onDeleted = jest.fn();
      await renderWithQueries(
        <CardView
          deckId={DECK_ID}
          cardId={(cardData as { id: string }).id}
          onPreview={jest.fn()}
          onEdit={jest.fn()}
          onDeleted={onDeleted}
        />,
        {
          getCards: returning([cardData]),
          getTemplate: returning(template()),
          getReviews: returning([]),
          ...overrides,
        },
      );
      await screen.findByRole("button", { name: "Delete" });
      return { alert, onDeleted };
    }

    function answer(alert: jest.SpyInstance, choice: "Cancel" | "Delete card" | "Reset progress") {
      const buttons: { text: string; onPress?: () => void }[] = alert.mock.lastCall[2];
      return act(() => buttons.find(({ text }) => text === choice)!.onPress?.());
    }

    afterEach(() => jest.restoreAllMocks());

    it("deletes the card once the dialog confirms, then leaves the view", async () => {
      const deleteEntries = jest.fn((_data: string) => Promise.resolve());
      const { alert, onDeleted } = await renderActions(GRADED, { deleteEntries });

      await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      expect(deleteEntries).not.toHaveBeenCalled();
      await answer(alert, "Delete card");

      await waitFor(() => expect(onDeleted).toHaveBeenCalled());
      expect(JSON.parse(deleteEntries.mock.calls[0][0])).toEqual({ ids: ["c2"] });
    });

    it("keeps the card when the dialog is cancelled", async () => {
      const deleteEntries = jest.fn((_data: string) => Promise.resolve());
      const { alert, onDeleted } = await renderActions(GRADED, { deleteEntries });

      await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      await answer(alert, "Cancel");

      expect(deleteEntries).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
    });

    it("shows a failed delete's error on the view", async () => {
      const deleteEntries = jest.fn(() => Promise.reject({ tag: "App", inner: { code: "db.delete" } }));
      const { alert, onDeleted } = await renderActions(GRADED, { deleteEntries });

      await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
      await answer(alert, "Delete card");

      expect(await screen.findByText("Failed to delete data")).toBeTruthy();
      expect(onDeleted).not.toHaveBeenCalled();
    });

    it("resets a graded card once the dialog confirms", async () => {
      const resetCardProgress = returning(card("c2", "**Berlin**", "Germany"));
      const { alert } = await renderActions(GRADED, { resetCardProgress });

      await fireEvent.press(screen.getByRole("button", { name: "Reset progress" }));
      expect(resetCardProgress).not.toHaveBeenCalled();
      await answer(alert, "Reset progress");

      await waitFor(() => expect(resetCardProgress).toHaveBeenCalled());
      expect(JSON.parse(resetCardProgress.mock.calls[0][0] as string)).toEqual({
        id: "c2",
      });
    });

    it("keeps the progress when the reset dialog is cancelled", async () => {
      const resetCardProgress = returning(card("c2", "**Berlin**", "Germany"));
      const { alert } = await renderActions(GRADED, { resetCardProgress });

      await fireEvent.press(screen.getByRole("button", { name: "Reset progress" }));
      await answer(alert, "Cancel");

      expect(resetCardProgress).not.toHaveBeenCalled();
    });

    it("suspends an untouched card", async () => {
      const setCardsSuspended = returning(null);
      await renderActions(card("c1", "Paris", "France"), { setCardsSuspended });

      await fireEvent.press(screen.getByRole("button", { name: "Suspend" }));

      await waitFor(() => expect(setCardsSuspended).toHaveBeenCalled());
      expect(JSON.parse(setCardsSuspended.mock.calls[0][0] as string)).toEqual({ ids: ["c1"], isSuspended: true });
    });

    it("marks a suspended card, and offers to unsuspend it", async () => {
      await renderActions(card("c1", "Paris", "France", { isSuspended: true }));
      expect(screen.getByRole("button", { name: "Unsuspend" })).toBeTruthy();
      expect(screen.getByText("New · Suspended")).toBeTruthy();
    });

    it("shows a failed suspend's error on the view", async () => {
      const setCardsSuspended = jest.fn(() => Promise.reject(new Error("disk full")));
      await renderActions(card("c1", "Paris", "France"), { setCardsSuspended });

      await fireEvent.press(screen.getByRole("button", { name: "Suspend" }));

      expect(await screen.findByRole("alert")).toBeTruthy();
    });

    it("offers no reset on an untouched card", async () => {
      await renderActions(card("c1", "Paris", "France"));

      expect(screen.queryByRole("button", { name: "Reset progress" })).toBeNull();
    });
  });
});

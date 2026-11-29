import { fireEvent, screen } from "@testing-library/react-native";
import { BACK, card, DECK_ID, FRONT, renderWithQueries, returning, template } from "../test/cards";
import { CardPreview } from "./card-preview";

function typedTemplate() {
  return template({
    content: {
      fields: [
        { id: FRONT, title: "Front", type: "markdown", isRequired: true },
        { id: BACK, title: "Back", type: "text", isRequired: false },
      ],
      layout: [
        { field: FRONT, operation: "display" },
        { field: BACK, operation: "type" },
      ],
    },
  });
}

describe("CardPreview", () => {
  it("shows the display field at once and the reveal field only after Continue", async () => {
    await renderWithQueries(<CardPreview deckId={DECK_ID} cardId="c1" />, {
      getCards: returning([card("c1", "**Paris**", "France")]),
      getTemplate: returning(template()),
    });

    expect(await screen.findByText("Paris")).toBeTruthy();
    expect(screen.queryByText("France")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Paris")).toBeTruthy();
    expect(screen.getByText("France")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
  });

  it.each([
    { typed: "FRANCE", isCorrect: true },
    { typed: "Spain", isCorrect: false },
  ])("compares a typed answer as a lesson does and writes nothing: $typed", async ({ typed, isCorrect }) => {
    const submitLessonResult = jest.fn();
    const updateCard = jest.fn();
    await renderWithQueries(<CardPreview deckId={DECK_ID} cardId="c1" />, {
      getCards: returning([card("c1", "**Paris**", "France")]),
      getTemplate: returning(typedTemplate()),
      submitLessonResult,
      updateCard,
    });

    await fireEvent.changeText(await screen.findByLabelText("Back"), typed);
    await fireEvent(screen.getByLabelText("Back"), "submitEditing");

    expect(screen.getByText(typed)).toBeTruthy();
    expect(screen.queryByText("France") !== null).toBe(!isCorrect);
    expect(screen.queryByLabelText("Back")).toBeNull();
    expect(submitLessonResult).not.toHaveBeenCalled();
    expect(updateCard).not.toHaveBeenCalled();
  });

  it("says so when the card is gone from its deck", async () => {
    await renderWithQueries(<CardPreview deckId={DECK_ID} cardId="c9" />, {
      getCards: returning([card("c1", "**Paris**", "France")]),
    });

    expect(await screen.findByText("This card no longer exists.")).toBeTruthy();
  });

  it("says so when the card's template is missing", async () => {
    await renderWithQueries(<CardPreview deckId={DECK_ID} cardId="c1" />, {
      getCards: returning([card("c1", "**Paris**", "France")]),
      getTemplate: returning(null),
    });

    expect(await screen.findByText("The card's template is missing, so its content cannot show.")).toBeTruthy();
  });
});

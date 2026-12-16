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
      layouts: [
        {
          id: "01900000-0000-7000-8000-0000000000a1",
          title: "Card 1",
          items: [
            { field: FRONT, operation: "display" },
            { field: BACK, operation: "type" },
          ],
        },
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
    { typed: "FRANCE", typedAnswer: {}, isCorrect: true },
    { typed: "Frances", typedAnswer: {}, isCorrect: false },
    { typed: "FRANCE", typedAnswer: { matchCase: true }, isCorrect: false },
  ])("compares a typed answer as a lesson does and writes nothing: $typed, $typedAnswer", async (row) => {
    const { typed, typedAnswer, isCorrect } = row;
    const submitLessonResult = jest.fn();
    const updateEntry = jest.fn();
    await renderWithQueries(<CardPreview deckId={DECK_ID} cardId="c1" />, {
      getCards: returning([card("c1", "**Paris**", "France")]),
      getTemplate: returning(typedTemplate()),
      getSettings: returning({ name: "learning", content: { typedAnswer } }),
      submitLessonResult,
      updateEntry,
    });

    await fireEvent.changeText(await screen.findByLabelText("Back"), typed);
    await fireEvent(screen.getByLabelText("Back"), "submitEditing");

    expect(screen.getByText(typed)).toBeTruthy();
    // WHY: a marked answer can show the correct value's text as one of its own segments too.
    expect(screen.queryAllByText("France").length > 0).toBe(!isCorrect);
    expect(screen.queryByLabelText("Back")).toBeNull();
    expect(submitLessonResult).not.toHaveBeenCalled();
    expect(updateEntry).not.toHaveBeenCalled();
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

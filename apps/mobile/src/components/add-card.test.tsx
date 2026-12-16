import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { BACK, card, DECK, DECK_ID, FRONT, renderWithQueries, returning, TEMPLATE_ID, template } from "../test/cards";
import { AddCard } from "./add-card";

async function renderAdd(addEntry = returning(card("c1", "Paris", "France"))) {
  await renderWithQueries(<AddCard deck={DECK} />, { getTemplate: returning(template()), addEntry });
  await screen.findByLabelText("Front");
  return { addEntry };
}

describe("AddCard", () => {
  it("adds a card with the deck's template, then clears the form for the next one", async () => {
    const { addEntry } = await renderAdd();

    await fireEvent.changeText(screen.getByLabelText("Front"), "Paris");
    await fireEvent.changeText(screen.getByLabelText("Back"), "France");
    await fireEvent.press(screen.getByRole("button", { name: "Add a card" }));

    expect(await screen.findByText("Cards added: 1")).toBeTruthy();
    expect(JSON.parse(addEntry.mock.calls[0][0] as string)).toEqual({
      deckId: DECK_ID,
      templateId: TEMPLATE_ID,
      content: { [FRONT]: { text: "Paris" }, [BACK]: { text: "France" } },
    });
    await waitFor(() => expect(screen.getByLabelText("Front").props.value).toBe(""));
    expect(screen.getByLabelText("Back").props.value).toBe("");
  });

  it("refuses a blank required field without adding, and keeps the draft", async () => {
    const { addEntry } = await renderAdd();

    await fireEvent.changeText(screen.getByLabelText("Back"), "France");
    await fireEvent.press(screen.getByRole("button", { name: "Add a card" }));

    expect(await screen.findByText("This field can't be empty")).toBeTruthy();
    expect(addEntry).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Back").props.value).toBe("France");
  });
});

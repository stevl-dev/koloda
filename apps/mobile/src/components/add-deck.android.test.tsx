import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { algorithm, DECK, learningSettings, renderWithQueries, returning, TEMPLATE_ID, template } from "../test/cards";
import { AddDeck } from "./add-deck";
import { SheetHost } from "./sheet-host";

const OTHER_TEMPLATE = "01900000-0000-7000-8000-000000000202";

async function renderAddDeck(addDeck: jest.Mock) {
  const onAdded = jest.fn();
  await renderWithQueries(
    <SheetHost>
      <AddDeck onAdded={onAdded} />
    </SheetHost>,
    {
      getSettings: returning(learningSettings({ algorithm: DECK.algorithmId, template: TEMPLATE_ID })),
      getAlgorithms: returning([algorithm({ id: DECK.algorithmId, title: "FSRS" })]),
      getTemplates: returning([template(), template({ id: OTHER_TEMPLATE, title: "Cloze" })]),
      addDeck,
    },
  );
  await screen.findByRole("combobox", { name: "Template" });
  return onAdded;
}

describe("AddDeck on Android", () => {
  it("adds a deck with the template chosen from the select", async () => {
    const addDeck = jest.fn((data: string) =>
      Promise.resolve(JSON.stringify({ ...DECK, ...JSON.parse(data), createdAt: "2026-01-01T00:00:00.000Z" })),
    );
    const onAdded = await renderAddDeck(addDeck);

    await fireEvent.changeText(screen.getByLabelText("Title"), "Italian");
    await fireEvent.press(screen.getByRole("combobox", { name: "Template" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Cloze" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(JSON.parse(addDeck.mock.calls[0][0])).toEqual({
      title: "Italian",
      algorithmId: DECK.algorithmId,
      templateId: OTHER_TEMPLATE,
    });
  });

  it("shows a blank title's error under the field and adds nothing", async () => {
    const addDeck = jest.fn();
    await renderAddDeck(addDeck);

    await fireEvent.press(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("Title can't be empty")).toBeTruthy();
    expect(addDeck).not.toHaveBeenCalled();
  });
});

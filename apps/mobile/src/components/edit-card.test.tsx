import { queryKeys } from "@koloda/core-react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { fromWire } from "@koloda/native-host";
import { BACK, card, DECK_ID, FRONT, renderWithQueries, returning, template } from "../test/cards";
import { EditCard } from "./edit-card";

const CARD = card("c1", "Paris", "France");

async function renderEdit(
  updateEntry = returning({ ...CARD, content: { [FRONT]: { text: "Lyon" }, [BACK]: { text: "France" } } }),
) {
  // WHY: the list is read when the form returns; the refetch after the write may land later, from the stub.
  const listAtSave: { current?: { content: Record<string, { text: string }> }[] } = {};
  const onSaved = jest.fn(() => {
    listAtSave.current = client.getQueryData(queryKeys.cards.deck({ deckId: DECK_ID }));
  });
  const { client } = await renderWithQueries(<EditCard deckId={DECK_ID} cardId="c1" onSaved={onSaved} />, {
    getCards: returning([CARD]),
    getTemplate: returning(template()),
    updateEntry,
  });
  await screen.findByDisplayValue("Paris");
  return { client, onSaved, updateEntry, listAtSave };
}

describe("EditCard", () => {
  it("saves the edited content, puts the saved card in its deck's list, and returns", async () => {
    const { onSaved, updateEntry, listAtSave } = await renderEdit();

    await fireEvent.changeText(screen.getByLabelText("Front"), "Lyon");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(JSON.parse(updateEntry.mock.calls[0][0] as string)).toEqual({
      id: "c1",
      values: { content: { [FRONT]: { text: "Lyon" }, [BACK]: { text: "France" } } },
    });
    expect(listAtSave.current?.[0].content[FRONT].text).toBe("Lyon");
  });

  it("refuses a blank required field and shows why under it, without saving", async () => {
    const { onSaved, updateEntry } = await renderEdit();

    await fireEvent.changeText(screen.getByLabelText("Front"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("This field can't be empty")).toBeTruthy();
    expect(updateEntry).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("shows a rejected save's error and stays on the form", async () => {
    const updateEntry = jest.fn(() => Promise.reject({ tag: "App", inner: { code: "db.update" } }));
    const { onSaved } = await renderEdit(updateEntry);

    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Failed to update data")).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Paris")).toBeTruthy();
  });

  it("takes a change synced from desktop into an untouched form", async () => {
    const { client } = await renderEdit();

    await act(async () => {
      client.setQueryData(queryKeys.cards.deck({ deckId: DECK_ID }), [fromWire(card("c1", "Paris, France", "France"))]);
    });

    expect(await screen.findByDisplayValue("Paris, France")).toBeTruthy();
  });
});

describe("EditCard of an entry with several cards", () => {
  it("says the change shows on each of the entry's cards", async () => {
    await renderWithQueries(<EditCard deckId={DECK_ID} cardId="c1" onSaved={jest.fn()} />, {
      getCards: returning([CARD, card("c2", "France", "Paris", { entryId: "c1" })]),
      getTemplate: returning(template()),
    });

    expect(await screen.findByText("This card's entry has 2 cards; a change to it shows on all of them.")).toBeTruthy();
  });

  it("says nothing of other cards when the entry has one", async () => {
    await renderEdit();

    expect(screen.queryByText(/entry has/)).toBeNull();
  });
});

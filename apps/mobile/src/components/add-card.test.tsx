import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";
import { BACK, card, DECK, DECK_ID, FRONT, renderWithQueries, returning, TEMPLATE_ID, template } from "../test/cards";
import { memoryPreferences } from "../test/memory-preferences";
import { AddCard } from "./add-card";

async function renderAdd({
  addEntry = returning(card("c1", "Paris", "France")),
  deck = DECK,
  deckTemplate = template(),
  preferences = memoryPreferences(),
} = {}) {
  await renderWithQueries(<AddCard deck={deck} />, { getTemplate: returning(deckTemplate), addEntry }, preferences);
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

describe("AddCard draft", () => {
  let listeners: Set<(state: AppStateStatus) => void>;

  beforeEach(() => {
    listeners = new Set();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    });
  });

  afterEach(() => {
    AppState.currentState = "active";
    jest.restoreAllMocks();
  });

  async function moveTo(state: AppStateStatus) {
    AppState.currentState = state;
    await act(async () => listeners.forEach((listener) => listener(state)));
  }

  // The system ends the app in the background; the next launch starts in the foreground.
  async function closeInBackground() {
    await moveTo("background");
    await screen.unmount();
    AppState.currentState = "active";
  }

  const front = () => screen.getByLabelText("Front").props.value as string;
  const type = (text: string) => fireEvent.changeText(screen.getByLabelText("Front"), text);

  it("shows the typed text again after the system closed the app, and adds it", async () => {
    const preferences = memoryPreferences();
    await renderAdd({ preferences });
    await type("Paris");
    await closeInBackground();

    const { addEntry } = await renderAdd({ preferences });
    expect(front()).toBe("Paris");
    await fireEvent.press(screen.getByRole("button", { name: "Add a card" }));

    await screen.findByText("Cards added: 1");
    expect(JSON.parse(addEntry.mock.calls[0][0] as string).content).toEqual({
      [FRONT]: { text: "Paris" },
      [BACK]: { text: "" },
    });
    await closeInBackground();
    await renderAdd({ preferences });
    expect(front()).toBe("");
  });

  it("forgets the text when the user goes back", async () => {
    const preferences = memoryPreferences();
    await renderAdd({ preferences });
    await type("Paris");
    await moveTo("background");
    await moveTo("active");
    await screen.unmount();

    await renderAdd({ preferences });

    expect(front()).toBe("");
  });

  it("forgets the text once the user has erased it", async () => {
    const preferences = memoryPreferences();
    await renderAdd({ preferences });
    await type("Paris");
    await moveTo("background");
    await moveTo("active");
    await type("");
    await closeInBackground();

    await renderAdd({ preferences });

    expect(front()).toBe("");
  });

  it("keeps the text for its own deck while another deck's form opens and closes", async () => {
    const preferences = memoryPreferences();
    await renderAdd({ preferences });
    await type("Paris");
    await closeInBackground();

    await renderAdd({ preferences, deck: { ...DECK, id: "01900000-0000-7000-8000-000000000102" } });
    expect(front()).toBe("");
    await screen.unmount();

    await renderAdd({ preferences });
    expect(front()).toBe("Paris");
  });

  it("starts empty when the deck has another template by then, even a clone with the same fields", async () => {
    const preferences = memoryPreferences();
    await renderAdd({ preferences });
    await type("Paris");
    await closeInBackground();

    const clone = template({ id: "01900000-0000-7000-8000-000000000202" });
    await renderAdd({ preferences, deck: { ...DECK, templateId: clone.id }, deckTemplate: clone });

    expect(front()).toBe("");
  });

  it("brings back only the text of fields the template still has", async () => {
    const preferences = memoryPreferences();
    await renderAdd({ preferences });
    await type("Paris");
    await fireEvent.changeText(screen.getByLabelText("Back"), "France");
    await closeInBackground();

    const deckTemplate = template({
      isLocked: false,
      content: {
        fields: [{ id: FRONT, title: "Front", type: "markdown", isRequired: true }],
        layouts: [
          {
            id: "01900000-0000-7000-8000-0000000000a1",
            title: "Card 1",
            items: [{ field: FRONT, operation: "display" }],
          },
        ],
      },
    });
    const { addEntry } = await renderAdd({ preferences, deckTemplate });
    await fireEvent.press(screen.getByRole("button", { name: "Add a card" }));

    await screen.findByText("Cards added: 1");
    expect(JSON.parse(addEntry.mock.calls[0][0] as string).content).toEqual({ [FRONT]: { text: "Paris" } });
  });
});

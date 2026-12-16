import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { DEFAULT_INTERFACE_SETTINGS } from "@koloda/app";
import { LIGHT_PALETTES } from "../colors";
import { promptText, renderAssistant, replying } from "../test/assistant";

jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

const MENTIONABLES = {
  getDecks: async () => JSON.stringify([{ id: "d1", title: "Spanish", templateId: "t1", notes: null }]),
  getTemplates: async () =>
    JSON.stringify([
      {
        id: "t1",
        title: "Basic",
        content: { fields: [], layouts: [{ id: "01900000-0000-7000-8000-0000000000a1", title: "Card 1", items: [] }] },
      },
    ]),
  getAlgorithms: async () => JSON.stringify([{ id: "a1", title: "Spaced", content: {} }]),
};

const LINK = LIGHT_PALETTES[DEFAULT_INTERFACE_SETTINGS.lightTheme]!.link;

function prompt() {
  return screen.getByLabelText("Message");
}

// Types into the prompt as a keyboard does: the caret sits where the field put it, then the text changes.
async function type(text: string, caret = promptText().length) {
  await fireEvent(prompt(), "selectionChange", { nativeEvent: { selection: { start: caret, end: caret } } });
  await fireEvent.changeText(prompt(), text);
}

async function renderWithMentions() {
  return renderAssistant({
    chats: [replying("Noted"), replying("Again")],
    facade: MENTIONABLES,
    initialUrl: "/conversation/new",
  });
}

function listed() {
  return screen.queryAllByRole("menuitem").map((row) => row.props.accessibilityLabel as string);
}

describe("mentions in the phone's prompt", () => {
  it("lists decks, templates, and presets by title after an @, filters them, and closes on no match", async () => {
    await renderWithMentions();
    await screen.findByLabelText("Message");

    await type("Use @");

    await waitFor(() => expect(listed()).toEqual(["Basic, Template", "Spaced, Preset", "Spanish, Deck"]));
    await type("Use @SPA");
    expect(listed()).toEqual(["Spaced, Preset", "Spanish, Deck"]);
    await type("Use @spaz");
    expect(listed()).toEqual([]);
    await type("Use @spa");
    expect(listed()).toHaveLength(2);
  });

  it("opens no list for an @ inside a word", async () => {
    await renderWithMentions();
    await screen.findByLabelText("Message");

    await type("me@sp");

    expect(listed()).toEqual([]);
  });

  it("picks a mention as @Title in the link color, and the run gets its markup", async () => {
    const { chat } = await renderWithMentions();
    await screen.findByLabelText("Message");
    await type("Quiz me on @spa");
    await waitFor(() => expect(listed()).toHaveLength(2));

    await fireEvent.press(screen.getByRole("menuitem", { name: "Spanish, Deck" }));

    expect(promptText()).toBe("Quiz me on @Spanish ");
    expect(prompt().props.selection).toEqual({ start: 20, end: 20 });
    expect(listed()).toEqual([]);
    expect(screen.getByText("@Spanish")).toHaveStyle({ color: LINK });
    await type("Quiz me on @Spanish now");
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));

    await screen.findByText("Noted");
    expect(chat.mock.calls[0][1].messages.at(-1)?.content).toBe("Quiz me on @[Spanish](deck:d1) now");
  });

  it("removes a picked mention whole when a deletion reaches into it", async () => {
    await renderWithMentions();
    await screen.findByLabelText("Message");
    await type("@spa");
    await waitFor(() => expect(listed()).toHaveLength(2));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Spanish, Deck" }));

    await type("@Spanis ", 8);

    expect(promptText()).toBe(" ");
  });

  it("shows a sent message's mentions as their titles, copies them so, and Revert brings them back", async () => {
    await renderWithMentions();
    await screen.findByLabelText("Message");
    await type("Drill @spa");
    await waitFor(() => expect(listed()).toHaveLength(2));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Spanish, Deck" }));
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Noted");

    expect(screen.getByText("@Spanish")).toHaveStyle({ color: LINK });
    expect(screen.queryByText(/deck:d1/)).toBeNull();
    await fireEvent.press(screen.getAllByRole("button", { name: "Copy" }).at(-1)!);
    expect(jest.mocked(Clipboard.setStringAsync)).toHaveBeenCalledWith("Drill @Spanish");
    await fireEvent.press(screen.getByRole("button", { name: "Revert" }));

    expect(promptText()).toBe("Drill @Spanish");
  });
});

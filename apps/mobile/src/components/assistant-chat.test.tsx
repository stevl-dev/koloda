import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { Alert } from "react-native";
import { CardMarkdown } from "../cards/card-markdown";
import type * as CardMarkdownModule from "../cards/card-markdown";
import { conversationRows, holding, promptText, renderAssistant, replying, send } from "../test/assistant";
import type { Chat } from "../test/assistant";

jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

// WHY: a turn's text is what costs to render, so its renders are counted here.
jest.mock("../cards/card-markdown", () => {
  const actual = jest.requireActual<typeof CardMarkdownModule>("../cards/card-markdown");
  return { ...actual, CardMarkdown: jest.fn(actual.CardMarkdown) };
});

const HOUR = 3_600_000;

function rendersOf(text: string) {
  return jest.mocked(CardMarkdown).mock.calls.filter(([props]) => props.text === text).length;
}

describe("AssistantChat", () => {
  it("sends a prompt and shows the reply with its markdown rendered", async () => {
    await renderAssistant({ chats: [replying("Use **spaced** repetition.")], initialUrl: "/conversation/new" });

    await send("How do I learn?");

    expect(await screen.findByText("How do I learn?")).toBeTruthy();
    expect(await screen.findByText("spaced")).toBeTruthy();
    expect(screen.queryByText(/\*\*/)).toBeNull();
    expect(promptText()).toBe("");
  });

  it("does not render a finished reply again while the user types or the next reply streams", async () => {
    let stream: (text: string) => void = () => {};
    const gated: Chat = (onChunk) => {
      stream = (text) => onChunk({ kind: "text", text });
      stream("Second");
      return new Promise(() => {});
    };
    await renderAssistant({ chats: [replying("First reply"), gated], initialUrl: "/conversation/new" });
    await send("One");
    await screen.findByText("First reply");

    jest.mocked(CardMarkdown).mockClear();
    await fireEvent.changeText(screen.getByLabelText("Message"), "Tw");
    expect(promptText()).toBe("Tw");
    expect(rendersOf("First reply")).toBe(0);

    await send("Two");
    await screen.findByText("Second");
    jest.mocked(CardMarkdown).mockClear();
    await act(async () => stream(" reply"));
    expect(await screen.findByText("Second reply")).toBeTruthy();
    expect(rendersOf("First reply")).toBe(0);
  });

  it("stops a streaming run and keeps what it streamed", async () => {
    await renderAssistant({ chats: [holding("Half an ans")], initialUrl: "/conversation/new" });

    await send("Tell me");
    await fireEvent.press(await screen.findByRole("button", { name: "Stop" }));

    expect(await screen.findByText("Canceled")).toBeTruthy();
    expect(screen.getByText("Half an ans")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  });

  it("shows when a message was sent, and copies it and the finished reply", async () => {
    await renderAssistant({
      chats: [replying("See [Learning](koloda:settings/learning).")],
      initialUrl: "/conversation/new",
    });

    await send("Where is it?");
    await screen.findByText("Learning");
    expect(screen.getByText(/^Today at /)).toBeTruthy();
    for (const copy of screen.getAllByRole("button", { name: "Copy" })) await fireEvent.press(copy);

    expect(
      jest
        .mocked(Clipboard.setStringAsync)
        .mock.calls.map(([text]) => text)
        .sort(),
    ).toEqual(["See Learning.", "Where is it?"]);
  });

  it("offers Copy on a reply only once its run has ended", async () => {
    await renderAssistant({ chats: [holding("Half an ans")], initialUrl: "/conversation/new" });

    await send("Tell me");
    await screen.findByText("Half an ans");
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Stop" }));

    await screen.findByText("Canceled");
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(2);
  });

  it("reverts to a prompt, and Restore brings back the hidden turns and the draft", async () => {
    await renderAssistant({
      chats: [replying("First reply"), replying("Second reply")],
      initialUrl: "/conversation/new",
    });
    await send("First");
    await screen.findByText("First reply");
    await send("Second");
    await screen.findByText("Second reply");
    await fireEvent.changeText(screen.getByLabelText("Message"), "A draft");

    // WHY: the list is inverted, so the newest prompt's Revert comes first.
    await fireEvent.press(screen.getAllByRole("button", { name: "Revert" })[0]);

    expect(promptText()).toBe("Second");
    expect(screen.queryByText("Second reply")).toBeNull();
    expect(screen.getByText("First reply")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Restore" }));

    expect(promptText()).toBe("A draft");
    expect(screen.getByText("Second reply")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
  });

  it("sends a reverted prompt in place of the turns it hid", async () => {
    const { chat } = await renderAssistant({
      chats: [replying("First reply"), replying("Second reply"), replying("Edited reply")],
      initialUrl: "/conversation/new",
    });
    await send("First");
    await screen.findByText("First reply");
    await send("Second");
    await screen.findByText("Second reply");
    await fireEvent.press(screen.getAllByRole("button", { name: "Revert" })[0]);

    await send("Second, edited");

    expect(await screen.findByText("Edited reply")).toBeTruthy();
    expect(screen.queryByText("Second reply")).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
    expect(chat.mock.calls[2][1].messages.map((message) => message.content)).toEqual([
      "First",
      "First reply",
      "Second, edited",
    ]);
  });

  it("stops a streaming run when its prompt is reverted", async () => {
    await renderAssistant({ chats: [holding("Half an ans")], initialUrl: "/conversation/new" });
    await send("Tell me");
    await screen.findByText("Half an ans");

    await fireEvent.press(screen.getByRole("button", { name: "Revert" }));

    expect(screen.queryByText("Half an ans")).toBeNull();
    expect(promptText()).toBe("Tell me");
    expect(await screen.findByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("shows a failed run's error, and Retry runs it again", async () => {
    const failing: Chat = () => Promise.reject(new Error("The provider is down"));
    const { chat } = await renderAssistant({
      chats: [failing, replying("Back again")],
      initialUrl: "/conversation/new",
    });

    await send("Hello");

    expect(await screen.findByText("Failed")).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Back again")).toBeTruthy();
    expect(screen.queryByText("Failed")).toBeNull();
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("says so with no AI profile and opens the AI settings", async () => {
    await renderAssistant({ profiles: [], initialUrl: "/conversation/new" });

    await fireEvent.press(await screen.findByRole("button", { name: "Open AI settings" }));

    expect(await screen.findByText("AI settings screen")).toBeTruthy();
  });

  const DECK_ID = "0b9e3c1a-6f2d-4e8b-9a71-3c5d2e8f1a40";
  const LINKS = `See [Learning](koloda:settings/learning), [Spanish](koloda:deck/${DECK_ID}), [Hotkeys](koloda:settings/hotkeys), and [Elsewhere](koloda:nowhere).`;

  it.each([
    ["a screen", "Learning", "Learning settings screen"],
    ["a deck", "Spanish", `Deck ${DECK_ID} screen`],
  ])("opens %s from a link in a reply", async (_kind, label, opened) => {
    await renderAssistant({ chats: [replying(LINKS)], initialUrl: "/conversation/new" });
    await send("Where is it?");

    await fireEvent.press(await screen.findByText(label));

    expect(await screen.findByText(opened)).toBeTruthy();
  });

  it("shows a link to a screen the phone lacks, or to an unknown target, as its text", async () => {
    await renderAssistant({ chats: [replying(LINKS)], initialUrl: "/conversation/new" });
    await send("Where is it?");

    await screen.findByText("Learning");
    expect(screen.getAllByRole("link").map((link) => link.props.children)).toEqual([["Learning"], ["Spanish"]]);
    expect(screen.getByText(/Hotkeys, and Elsewhere\./)).toBeTruthy();
  });

  it("lists conversations in the order the library returns them", async () => {
    const conversations = conversationRows(
      new Map([
        ["c2", { id: "c2", title: "Newer", state: {}, createdAt: "2026-01-02T00:00:00.000Z" }],
        ["c1", { id: "c1", title: null, state: {}, createdAt: "2026-01-01T00:00:00.000Z" }],
      ]),
    );
    await renderAssistant({ conversations });

    await screen.findByText("Newer");
    expect(screen.getAllByText(/^(Newer|Untitled)$/).map((title) => title.props.children)).toEqual([
      "Newer",
      "Untitled",
    ]);
  });

  it("shows each row's age, and marks a saved conversation unread until its last run is read", async () => {
    const conversations = conversationRows(
      new Map([
        [
          "c2",
          {
            id: "c2",
            title: "Unread",
            state: { runs: { r1: {} } },
            hasTurns: true,
            isUnread: true,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: new Date(Date.now() - 3 * HOUR).toISOString(),
          },
        ],
        [
          "c1",
          {
            id: "c1",
            title: "Read",
            state: { runs: { r1: {} }, lastReadRunId: "r1" },
            hasTurns: true,
            isUnread: false,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      ]),
    );
    await renderAssistant({ conversations });

    await screen.findByText("Unread");
    expect(screen.getByText("3h")).toBeTruthy();
    expect(screen.getAllByLabelText("Unread", { exact: true })).toHaveLength(1);
  });

  it("marks a conversation running while its reply streams, then unread once it ends away from it", async () => {
    let finish = () => {};
    const gated: Chat = (onChunk) =>
      new Promise((resolve) => {
        finish = () => {
          onChunk({ kind: "text", text: "Done" });
          resolve(undefined);
        };
      });
    const conversations = conversationRows();
    await renderAssistant({ chats: [gated], conversations });
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));
    await send("Work on it");

    await act(() => router.back());

    expect(await screen.findByLabelText("Running")).toBeTruthy();
    expect(screen.queryByLabelText("Unread")).toBeNull();
    await act(() => finish());
    expect(await screen.findByLabelText("Unread")).toBeTruthy();
    expect(screen.queryByLabelText("Running")).toBeNull();
    await waitFor(() => expect(JSON.stringify([...conversations.rows.values()])).toContain("Done"));
  });

  it("offers Clone once the first run has ended", async () => {
    await renderAssistant({ chats: [holding("Half an ans")] });
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));
    await send("Tell me");
    await screen.findByText("Half an ans");

    expect(screen.getByRole("button", { name: "Clone" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "Stop" }));

    await screen.findByText("Canceled");
    expect(screen.getByRole("button", { name: "Clone" })).toBeEnabled();
  });

  it("clones a conversation into a copy with its turns and an empty prompt, and Back goes to the list", async () => {
    const conversations = conversationRows();
    await renderAssistant({ chats: [replying("Original reply")], conversations });
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));
    await send("Copy me");
    await screen.findByText("Original reply");
    await fireEvent.changeText(screen.getByLabelText("Message"), "A draft");

    await fireEvent.press(screen.getByRole("button", { name: "Clone" }));

    await waitFor(() => expect(conversations.rows.size).toBe(2));
    expect(screen.getByText("Original reply")).toBeTruthy();
    expect(screen.getByText("Copy me")).toBeTruthy();
    expect(promptText()).toBe("");
    await act(() => router.back());
    expect(await screen.findByRole("button", { name: "New conversation" })).toBeTruthy();
  });

  describe("a conversation that cannot be opened", () => {
    const NEWER = {
      id: "c1",
      title: "From the future",
      state: { schemaVersion: 2 },
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    let alert: jest.SpyInstance | undefined;

    afterEach(() => alert?.mockRestore());

    function confirmingAlerts() {
      alert = jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
        buttons?.find((button) => button.style === "destructive")?.onPress?.();
      });
    }

    it("says why, and Reset opens it empty under the same id", async () => {
      confirmingAlerts();
      const conversations = conversationRows(new Map([["c1", NEWER]]));
      await renderAssistant({ conversations, initialUrl: "/conversation/c1" });

      expect(await screen.findByText("Can't open this conversation")).toBeTruthy();
      expect(screen.getByText(/format version 2/)).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Reset conversation" }));

      expect(await screen.findByLabelText("Message")).toBeTruthy();
      expect(conversations.deleteConversation).toHaveBeenCalledWith(JSON.stringify({ id: "c1" }));
      await waitFor(() => expect(conversations.rows.get("c1")?.state).not.toEqual({ schemaVersion: 2 }));
    });

    it("keeps it as it was when Reset fails", async () => {
      confirmingAlerts();
      const conversations = conversationRows(new Map([["c1", NEWER]]));
      conversations.deleteConversation.mockImplementation(() => Promise.reject(new Error("disk full")));
      await renderAssistant({ conversations, initialUrl: "/conversation/c1" });

      await fireEvent.press(await screen.findByRole("button", { name: "Reset conversation" }));

      expect(await screen.findByText("The conversation could not be reset. Try again.")).toBeTruthy();
      expect(screen.getByText("Can't open this conversation")).toBeTruthy();
      expect(conversations.rows.get("c1")).toEqual(NEWER);
    });

    it("deletes it from the header and goes back to the list", async () => {
      const conversations = conversationRows(new Map([["c1", NEWER]]));
      await renderAssistant({ conversations });
      await fireEvent.press(await screen.findByText("From the future"));
      await screen.findByText("Can't open this conversation");

      await fireEvent.press(screen.getByRole("button", { name: "Delete" }));

      expect(await screen.findByText("No conversations yet.")).toBeTruthy();
      expect(conversations.rows.size).toBe(0);
    });
  });

  it("asks before deleting a conversation it could not open that had a run", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const conversations = conversationRows(
      new Map([
        [
          "c1",
          {
            id: "c1",
            title: "From the future",
            state: { schemaVersion: 2 },
            createdAt: "2026-01-01T00:00:00.000Z",
            hasTurns: true,
          },
        ],
      ]),
    );
    await renderAssistant({ conversations });
    await fireEvent.press(await screen.findByText("From the future"));
    await screen.findByText("Can't open this conversation");

    await fireEvent.press(screen.getByRole("button", { name: "Delete" }));

    expect(alert).toHaveBeenCalledTimes(1);
    expect(conversations.deleteConversation).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("deletes a conversation after asking, and goes back to the list", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === "destructive")?.onPress?.();
    });
    const conversations = conversationRows();
    await renderAssistant({ chats: [replying("Bye")], conversations });
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));
    await send("Delete me");
    await screen.findByText("Bye");

    await fireEvent.press(screen.getByRole("button", { name: "Delete" }));

    expect(alert).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(conversations.deleteConversation).toHaveBeenCalledTimes(1));
    expect(conversations.rows.size).toBe(0);
    expect(await screen.findByText("No conversations yet.")).toBeTruthy();
  });
});

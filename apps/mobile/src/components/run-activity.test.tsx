import { queryKeys } from "@koloda/core-react";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { holding, renderAssistant, send, streaming } from "../test/assistant";
import type { Chat } from "../test/assistant";

const DECKS = {
  decks: [
    { deckId: "d1", title: "Spanish" },
    { deckId: "d2", title: "Kanji" },
  ],
};

describe("RunActivityList", () => {
  it("shows each tool call with its label and summary, collapsed until pressed", async () => {
    await renderAssistant({
      chats: [
        streaming([
          { kind: "toolCall", call: { id: "t1", name: "list_decks", input: {} } },
          { kind: "toolResult", callId: "t1", output: DECKS },
          { kind: "toolCall", call: { id: "t2", name: "get_deck", input: { deckId: "gone" } } },
          { kind: "toolResult", callId: "t2", error: "Deck not found" },
          { kind: "text", text: "You have two decks." },
        ]),
      ],
      initialUrl: "/conversation/new",
    });

    await send("Which decks do I have?");

    const listRow = await screen.findByRole("button", { name: "List decks · 2 decks" });
    expect(screen.getByRole("button", { name: "Get deck · failed" })).toBeTruthy();
    expect(screen.queryByText("list_decks")).toBeNull();
    await fireEvent.press(listRow);
    expect(screen.getByText("list_decks")).toBeTruthy();
    expect(screen.getByText(/"Kanji"/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Get deck · failed" }));
    expect(screen.getByText("Deck not found")).toBeTruthy();
  });

  it("hides the pending status while a call runs, and marks it canceled when the run is stopped", async () => {
    const waitingOnTool: Chat = (onChunk, signal, request, reportSaved) => {
      request.onToolEvent?.({ kind: "toolCall", call: { id: "t1", name: "list_decks", input: {} } });
      return holding("")(onChunk, signal, request, reportSaved);
    };
    await renderAssistant({ chats: [waitingOnTool], initialUrl: "/conversation/new" });

    await send("Which decks do I have?");

    expect(await screen.findByLabelText("Running")).toBeTruthy();
    expect(screen.queryByText("Waiting for the reply…")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByRole("button", { name: "List decks · Canceled" })).toBeTruthy();
    expect(screen.queryByLabelText("Running")).toBeNull();
  });

  it("shows the model's thinking as a row that opens to its text", async () => {
    await renderAssistant({
      chats: [
        streaming([
          { kind: "reasoning", text: "The user wants a *short* answer." },
          { kind: "text", text: "Yes." },
        ]),
      ],
      initialUrl: "/conversation/new",
    });

    await send("Short?");

    await fireEvent.press(await screen.findByRole("button", { name: "Thought" }));
    expect(screen.getByText("short")).toBeTruthy();
  });

  it("refreshes the decks once add_deck saved a deck", async () => {
    const { client } = await renderAssistant({
      chats: [
        streaming([
          { kind: "toolCall", call: { id: "t1", name: "add_deck", input: { title: "Verbs" } } },
          { kind: "toolResult", callId: "t1", output: { deckId: "d3", title: "Verbs" } },
          { kind: "text", text: "Done." },
        ]),
      ],
      initialUrl: "/conversation/new",
    });
    client.setQueryData(queryKeys.decks.all(), []);

    await send("Make a Verbs deck");

    expect(await screen.findByRole("button", { name: "Create deck · Verbs" })).toBeTruthy();
    await waitFor(() => expect(client.getQueryState(queryKeys.decks.all())?.isInvalidated).toBe(true));
  });

  it("says when a run stopped at the tool step limit", async () => {
    await renderAssistant({
      chats: [streaming([{ kind: "text", text: "So far" }, { kind: "stepBudgetReached" }])],
      initialUrl: "/conversation/new",
    });

    await send("Keep going");

    expect(await screen.findByText("Stopped at the tool step limit")).toBeTruthy();
  });
});

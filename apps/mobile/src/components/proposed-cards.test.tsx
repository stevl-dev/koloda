import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { holding, renderAssistant, send, streaming } from "../test/assistant";
import type { Chat } from "../test/assistant";

const DECK_ID = "01900000-0000-7000-8000-000000000601";
const TEMPLATE_ID = "01900000-0000-7000-8000-000000000602";

const PROPOSAL = {
  deckId: DECK_ID,
  deckTitle: "Spanish",
  templateId: TEMPLATE_ID,
  templateFields: [
    { id: "f1", title: "Front", type: "text", isRequired: true },
    { id: "f2", title: "Back", type: "text", isRequired: false },
  ],
  cards: [{ fields: { Front: "uno", Back: "one" } }, { fields: { Front: "dos", Back: "two" } }],
  rejectedCount: 0,
};

const proposing: Chat = streaming([
  { kind: "toolCall", call: { id: "t1", name: "propose_cards", input: {} } },
  { kind: "toolResult", callId: "t1", output: PROPOSAL },
  { kind: "text", text: "Here are two cards." },
]);

function sentCards(addEntries: jest.Mock): Array<{ content: Record<string, { text: string }> }> {
  return JSON.parse(addEntries.mock.calls.at(-1)?.[0] as string);
}

const deckExists = { getDeck: jest.fn(async () => JSON.stringify({ id: DECK_ID, title: "Spanish" })) };
const templateExists = { getTemplate: jest.fn(async () => JSON.stringify({ id: TEMPLATE_ID, title: "Basic" })) };

describe("ProposedCards", () => {
  it("shows every proposed card selected with its fields, and adds the selected ones", async () => {
    const addEntries = jest.fn(async () => JSON.stringify([{}, {}]));
    await renderAssistant({
      chats: [proposing],
      facade: { ...deckExists, ...templateExists, addEntries },
      initialUrl: "/conversation/new",
    });

    await send("Make cards");

    const first = await screen.findByRole("checkbox", { name: "Card 1" });
    expect(first).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Card 2" })).toBeChecked();
    expect(screen.getByText("uno")).toBeTruthy();
    expect(screen.getAllByText("Back")).toHaveLength(2);
    await fireEvent.press(first);
    expect(screen.getByRole("checkbox", { name: "Select all" })).toBePartiallyChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Add cards" }));

    expect(await screen.findByText("Added")).toBeTruthy();
    expect(sentCards(addEntries)).toEqual([
      { deckId: DECK_ID, templateId: TEMPLATE_ID, content: { f1: { text: "dos" }, f2: { text: "two" } } },
    ]);
    expect(screen.getByRole("checkbox", { name: "Card 1" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Add cards" })).toBeDisabled();
  });

  it("marks each card by the deck's own answer, and a card it refused cannot be added again", async () => {
    const addEntries = jest.fn(async () => JSON.stringify([{}, { error: { code: "validation.common.required" } }]));
    await renderAssistant({
      chats: [proposing],
      facade: { ...deckExists, ...templateExists, addEntries },
      initialUrl: "/conversation/new",
    });

    await send("Make cards");
    await fireEvent.press(await screen.findByRole("button", { name: "Add cards" }));

    expect(await screen.findByText("Added")).toBeTruthy();
    expect(screen.getByText("Not added")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /^Card/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Select all" })).toBeNull();
  });

  it("returns the cards to selected when the add never reached the deck", async () => {
    const addEntries = jest
      .fn<Promise<string>, [string]>()
      .mockRejectedValueOnce(new Error("disk is busy"))
      .mockResolvedValueOnce(JSON.stringify([{}, {}]));
    await renderAssistant({
      chats: [proposing],
      facade: { ...deckExists, ...templateExists, addEntries },
      initialUrl: "/conversation/new",
    });

    await send("Make cards");
    await fireEvent.press(await screen.findByRole("button", { name: "Add cards" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Add cards" })).toBeEnabled());
    expect(screen.getByRole("checkbox", { name: "Card 1" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Card 2" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Add cards" }));
    await waitFor(() => expect(screen.getAllByText("Added")).toHaveLength(2));
  });

  it("keeps Add disabled while the run can still propose more cards", async () => {
    const stillProposing: Chat = (onChunk, signal, request, reportSaved) => {
      request.onToolEvent?.({ kind: "toolCall", call: { id: "t1", name: "propose_cards", input: {} } });
      request.onToolEvent?.({ kind: "toolResult", callId: "t1", output: PROPOSAL });
      return holding("")(onChunk, signal, request, reportSaved);
    };
    await renderAssistant({
      chats: [stillProposing],
      facade: { ...deckExists, ...templateExists },
      initialUrl: "/conversation/new",
    });

    await send("Make cards");

    expect(await screen.findByRole("checkbox", { name: "Card 1" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Add cards" })).toBeDisabled();
  });

  it("shows the cards read-only when their deck was deleted", async () => {
    await renderAssistant({
      chats: [proposing],
      facade: { getDeck: jest.fn(async () => "null"), ...templateExists },
      initialUrl: "/conversation/new",
    });

    await send("Make cards");

    expect(await screen.findByText("The deck is gone, so these cards cannot be added.")).toBeTruthy();
    expect(screen.getByText("uno")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Card 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add cards" })).toBeNull();
  });
});

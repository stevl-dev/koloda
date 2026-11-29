import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { conversationRows, renderAssistant, replying, send } from "../test/assistant";

// WHY: a file of its own: rendering the router twice in one test leaves navigation state that breaks later tests.
describe("AssistantChat after a restart", () => {
  it("opens a saved conversation with its messages after the app restarts", async () => {
    const conversations = conversationRows();
    const first = await renderAssistant({ chats: [replying("Saved reply")], conversations, initialUrl: "/assistant" });
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));
    await send("Remember this");
    await screen.findByText("Saved reply");
    await waitFor(() =>
      expect([...conversations.rows.values()].some((row) => JSON.stringify(row.state).includes("Saved reply"))).toBe(
        true,
      ),
    );
    first.view.unmount();
    const [saved] = conversations.rows.keys();

    await renderAssistant({ conversations, initialUrl: `/conversation/${saved}` });

    expect(await screen.findByText("Saved reply")).toBeTruthy();
    expect(screen.getByText("Remember this")).toBeTruthy();
  });
});

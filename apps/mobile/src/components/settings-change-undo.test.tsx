import type { SettingsChange } from "@koloda/ai";
import { queryKeys, schemeAtom } from "@koloda/core-react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderAssistant, send, streaming } from "../test/assistant";
import type { Chat } from "../test/assistant";

const toDark = { changes: [{ field: "interface.scheme", from: "light", to: "dark" }] } satisfies {
  changes: SettingsChange[];
};

// A run whose change_settings call saves, which the host reports before the tool's result streams.
function changing(output: { changes: SettingsChange[] }): Chat {
  const steps = streaming([
    { kind: "toolCall", call: { id: "t1", name: "change_settings", input: {} } },
    { kind: "toolResult", callId: "t1", output },
    { kind: "text", text: "Done." },
  ]);
  return (onChunk, signal, request, reportSaved) => {
    reportSaved(output.changes);
    return steps(onChunk, signal, request, reportSaved);
  };
}

// The settings rows the façade keeps: what a save writes, a read returns.
function settingsRows(rows: Record<string, Record<string, unknown>>) {
  return {
    getSettings: jest.fn(async (args: string) => {
      const { name } = JSON.parse(args) as { name: string };
      return JSON.stringify(rows[name] ? { name, content: rows[name], createdAt: 1, updatedAt: null } : null);
    }),
    setSettings: jest.fn(async (data: string) => {
      const { name, content } = JSON.parse(data) as { name: string; content: Record<string, unknown> };
      rows[name] = content;
      return JSON.stringify({ name, content, createdAt: 1, updatedAt: 2 });
    }),
  };
}

describe("SettingsChangeUndo", () => {
  it("shows the assistant's interface change in the open app at once", async () => {
    const { store } = await renderAssistant({ chats: [changing(toDark)], initialUrl: "/conversation/new" });
    await act(() => store.set(schemeAtom, "light"));

    await send("Use dark mode");

    expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
    expect(store.get(schemeAtom)).toBe("dark");
  });

  it("refreshes the learning settings the assistant changed", async () => {
    const { client } = await renderAssistant({
      chats: [changing({ changes: [{ field: "learning.dayStartsAt", from: "04:00", to: "05:00" }] })],
      initialUrl: "/conversation/new",
    });
    client.setQueryData(queryKeys.settings.detail("learning"), {});

    await send("Start my day at five");

    await screen.findByRole("button", { name: "Undo" });
    expect(client.getQueryState(queryKeys.settings.detail("learning"))?.isInvalidated).toBe(true);
  });

  it("Undo writes the old value back, shows it, and the row then offers no Undo", async () => {
    const rows = settingsRows({ interface: { language: "en", scheme: "dark" } });
    const { store } = await renderAssistant({
      chats: [changing(toDark)],
      facade: rows,
      initialUrl: "/conversation/new",
    });

    await send("Use dark mode");
    await fireEvent.press(await screen.findByRole("button", { name: "Undo" }));

    expect(await screen.findByText("Undone")).toBeTruthy();
    expect(JSON.parse(rows.setSettings.mock.calls[0][0])).toMatchObject({
      name: "interface",
      content: { language: "en", scheme: "light" },
    });
    expect(store.get(schemeAtom)).toBe("light");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps Undo with the error when the old value cannot be saved", async () => {
    const rows = settingsRows({ interface: { language: "en", scheme: "dark" } });
    rows.setSettings.mockRejectedValueOnce({ tag: "App", inner: { code: "db.update" } });
    await renderAssistant({ chats: [changing(toDark)], facade: rows, initialUrl: "/conversation/new" });

    await send("Use dark mode");
    await fireEvent.press(await screen.findByRole("button", { name: "Undo" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled());
    expect(screen.queryByText("Undone")).toBeNull();
  });
});

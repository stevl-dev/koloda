import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderWithQueries } from "../test/cards";
import { AddAIProfile } from "./add-ai-profile";

async function renderAdd() {
  const addAiProfile = jest.fn((_data: string) => Promise.resolve("{}"));
  const onAdded = jest.fn();
  await renderWithQueries(<AddAIProfile onAdded={onAdded} />, { addAiProfile });
  return { addAiProfile, onAdded };
}

describe("AddAIProfile", () => {
  it("adds a profile for a provider that needs a key, with the key typed", async () => {
    const { addAiProfile, onAdded } = await renderAdd();

    await fireEvent.changeText(screen.getByLabelText("Title"), "Work");
    await fireEvent.changeText(screen.getByLabelText("API key"), "sk-123");
    await fireEvent.press(screen.getByRole("button", { name: "Add profile" }));

    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(JSON.parse(addAiProfile.mock.calls[0][0])).toEqual({
      title: "Work",
      secrets: { provider: "openrouter", apiKey: "sk-123" },
    });
  });

  it("adds a keyless local profile on its default address once its provider is chosen", async () => {
    const { addAiProfile } = await renderAdd();

    await fireEvent.press(screen.getByRole("radio", { name: "Ollama" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add profile" }));

    await waitFor(() => expect(addAiProfile).toHaveBeenCalled());
    expect(JSON.parse(addAiProfile.mock.calls[0][0])).toEqual({
      secrets: { provider: "ollama", baseUrl: "http://localhost:11434" },
    });
  });

  it("keeps the typed title when another provider is chosen, and resets the provider's own fields", async () => {
    const { addAiProfile } = await renderAdd();

    await fireEvent.changeText(screen.getByLabelText("Title"), "Home");
    await fireEvent.changeText(screen.getByLabelText("API key"), "sk-123");
    await fireEvent.press(screen.getByRole("radio", { name: "Ollama" }));
    await fireEvent.press(screen.getByRole("button", { name: "Add profile" }));

    await waitFor(() => expect(addAiProfile).toHaveBeenCalled());
    expect(JSON.parse(addAiProfile.mock.calls[0][0])).toEqual({
      title: "Home",
      secrets: { provider: "ollama", baseUrl: "http://localhost:11434" },
    });
  });

  it("shows a missing key's error under its field and keeps the draft", async () => {
    const { addAiProfile, onAdded } = await renderAdd();

    await fireEvent.changeText(screen.getByLabelText("Title"), "Work");
    await fireEvent.press(screen.getByRole("button", { name: "Add profile" }));

    expect(await screen.findByText("API key can't be empty")).toBeTruthy();
    expect(screen.getByLabelText("Title").props.value).toBe("Work");
    expect(addAiProfile).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it("refuses plain http to a public host under the base URL, and adds plain http to the local network", async () => {
    const { addAiProfile } = await renderAdd();

    await fireEvent.press(screen.getByRole("radio", { name: "Ollama" }));
    await fireEvent.changeText(screen.getByLabelText("Base URL"), "http://example.com:11434");
    await fireEvent.press(screen.getByRole("button", { name: "Add profile" }));
    expect(await screen.findByText(/Plain http works only for this phone or the local network/)).toBeTruthy();
    expect(addAiProfile).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText("Base URL"), "http://192.168.1.10:11434");
    await fireEvent.press(screen.getByRole("button", { name: "Add profile" }));
    await waitFor(() => expect(addAiProfile).toHaveBeenCalled());
    expect(JSON.parse(addAiProfile.mock.calls[0][0])).toEqual({
      secrets: { provider: "ollama", baseUrl: "http://192.168.1.10:11434" },
    });
  });
});

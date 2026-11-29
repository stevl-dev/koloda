import type { AIModel, AIProfile } from "@koloda/ai";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { PROFILE, memoryPreferences, renderAssistant, replying, send } from "../test/assistant";

const OTHER = { ...PROFILE, id: "01900000-0000-7000-8000-000000000502", title: "Remote" } as AIProfile;
const PLAIN = { id: "plain", name: "Plain" } as AIModel;
const THINKER = {
  id: "thinker",
  name: "Thinker",
  supported_reasoning_levels: [
    { effort: "low", description: "" },
    { effort: "high", description: "" },
  ],
  default_reasoning_level: "low",
} as AIModel;
const MODELS = { [PROFILE.id]: [PLAIN, THINKER], [OTHER.id]: [{ id: "far", name: "Far" } as AIModel] };

async function openPicker() {
  await fireEvent.press(await screen.findByRole("button", { name: /·|Choose a model/ }));
  await screen.findByText("Profile");
}

describe("ModelPicker", () => {
  it("chooses a profile, a model, and a reasoning level, and the next run uses them", async () => {
    const { chat } = await renderAssistant({
      chats: [replying("Thought it through")],
      profiles: [PROFILE, OTHER],
      models: MODELS,
      initialUrl: "/conversation/new",
    });

    await openPicker();
    await fireEvent.press(screen.getByRole("radio", { name: "Remote" }));
    expect(await screen.findByRole("radio", { name: "Far" })).toBeSelected();
    await fireEvent.press(screen.getByRole("radio", { name: "Local" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "Thinker" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "high" }));
    await act(() => router.back());
    await send("Think hard");

    await waitFor(() => expect(chat).toHaveBeenCalledTimes(1));
    const [profileId, request] = chat.mock.calls[0]!;
    expect(profileId).toBe(PROFILE.id);
    expect(request.input).toEqual(expect.objectContaining({ modelId: "thinker", reasoningEffort: "high" }));
  });

  it("offers only a profile's allowed models, and no levels for a model without them", async () => {
    await renderAssistant({
      profiles: [{ ...PROFILE, whitelistModelIds: ["plain"] } as AIProfile],
      models: MODELS,
      initialUrl: "/conversation/new",
    });

    await openPicker();

    expect(await screen.findByRole("radio", { name: "Plain" })).toBeSelected();
    expect(screen.queryByRole("radio", { name: "Thinker" })).toBeNull();
    expect(screen.queryByText("Reasoning")).toBeNull();
  });

  it("starts a new conversation on the last choice, and keeps it in the preferences", async () => {
    const preferences = memoryPreferences();
    await renderAssistant({ chats: [replying("Hi")], profiles: [PROFILE, OTHER], models: MODELS, preferences });
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));
    await send("Hello");
    await screen.findByText("Hi");

    await openPicker();
    await fireEvent.press(screen.getByRole("radio", { name: "Remote" }));
    await screen.findByRole("radio", { name: "Far" });
    await act(() => router.back());
    await act(() => router.back());
    await fireEvent.press(await screen.findByRole("button", { name: "New conversation" }));

    expect(await screen.findByRole("button", { name: "Remote · Far" })).toBeTruthy();
    expect(preferences.getItem("koloda:global-ai-profile-state")).toContain(OTHER.id);
  });
});

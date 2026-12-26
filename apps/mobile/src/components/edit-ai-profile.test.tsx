import type { AIProfile } from "@koloda/ai";
import { useAIProfilesModels } from "@koloda/ai-react/profiles";
import { aiRuntimeAtom, queryKeys } from "@koloda/core-react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Text } from "react-native";
import { queryProviders, renderWithQueries } from "../test/cards";
import { EditAIProfile } from "./edit-ai-profile";

const PROFILE_ID = "01900000-0000-7000-8000-000000000501";

// A public profile, as the façade lists it: the key redacted, its presence flagged.
const PROFILE = {
  id: PROFILE_ID,
  title: "Work",
  secrets: { provider: "openrouter", apiKey: null },
  hasSecrets: true,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
} as unknown as AIProfile;

async function renderEdit(overrides: { removeAiProfile?: jest.Mock } = {}) {
  const updateAiProfile = jest.fn((_data: string) => Promise.resolve("{}"));
  const removeAiProfile = overrides.removeAiProfile ?? jest.fn((_data: string) => Promise.resolve());
  const onDone = jest.fn();
  const onModels = jest.fn();
  const { client } = await renderWithQueries(<EditAIProfile profile={PROFILE} onModels={onModels} onDone={onDone} />, {
    updateAiProfile,
    removeAiProfile,
  });
  return { client, updateAiProfile, removeAiProfile, onDone, onModels };
}

const MODELS_KEY = queryKeys.ai.models(PROFILE_ID);
const CACHED_MODELS = [{ id: "old", name: "Old model", context_length: 0 }];

// Reads the model list as a chat still open beneath the screen does.
function OpenChat() {
  const { byProfileId } = useAIProfilesModels([PROFILE_ID]);
  return <Text>{byProfileId[PROFILE_ID].models.map(({ name }) => name).join()}</Text>;
}

function answer(alert: jest.SpyInstance, choice: "Cancel" | "Delete") {
  const buttons: { text: string; onPress?: () => void }[] = alert.mock.lastCall[2];
  return act(() => buttons.find(({ text }) => text === choice)!.onPress?.());
}

describe("EditAIProfile", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps the stored key on a title-only edit, sending no secrets", async () => {
    const { updateAiProfile, onDone } = await renderEdit();

    expect(screen.queryByLabelText("API key")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Home");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(JSON.parse(updateAiProfile.mock.calls[0][0])).toEqual({ id: PROFILE_ID, title: "Home" });
  });

  it("sends a new key once Replace opens the field", async () => {
    const { updateAiProfile } = await renderEdit();

    await fireEvent.press(screen.getByRole("button", { name: "Replace the stored key" }));
    await fireEvent.changeText(screen.getByLabelText("API key"), "sk-new");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateAiProfile).toHaveBeenCalled());
    expect(JSON.parse(updateAiProfile.mock.calls[0][0])).toEqual({
      id: PROFILE_ID,
      title: "Work",
      secrets: { provider: "openrouter", apiKey: "sk-new" },
    });
  });

  it("drops the cached model list once an edit saves, so the next reader asks the provider again", async () => {
    const { client, onDone } = await renderEdit();
    client.setQueryData(MODELS_KEY, CACHED_MODELS);

    await fireEvent.press(screen.getByRole("button", { name: "Replace the stored key" }));
    await fireEvent.changeText(screen.getByLabelText("API key"), "sk-new");
    expect(client.getQueryData(MODELS_KEY)).toEqual(CACHED_MODELS);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(client.getQueryData(MODELS_KEY)).toBeUndefined();
  });

  it("drops the cached model list before Models opens", async () => {
    const { client, onModels } = await renderEdit();
    client.setQueryData(MODELS_KEY, CACHED_MODELS);
    const cachedOnOpen: unknown[] = [];
    onModels.mockImplementation(() => cachedOnOpen.push(client.getQueryData(MODELS_KEY)));

    await fireEvent.press(screen.getByRole("link", { name: "Models" }));

    expect(cachedOnOpen).toEqual([undefined]);
  });

  // WHY: removing the list empties the cache as a reset does, so only a reader mounted beneath tells the two apart.
  it.each([
    {
      when: "an edit saves",
      trigger: async () => {
        await fireEvent.changeText(screen.getByLabelText("Title"), "Home");
        await fireEvent.press(screen.getByRole("button", { name: "Save" }));
      },
    },
    { when: "Models opens", trigger: () => fireEvent.press(screen.getByRole("link", { name: "Models" })) },
  ])("lists the models anew in a chat open beneath once $when", async ({ trigger }) => {
    const listModels = jest
      .fn()
      .mockResolvedValueOnce(CACHED_MODELS)
      .mockResolvedValue([{ id: "new", name: "New model", context_length: 0 }]);
    const { store, Providers } = queryProviders({ updateAiProfile: () => Promise.resolve("{}") });
    store.set(aiRuntimeAtom, { ...store.get(aiRuntimeAtom)!, listModels });
    await render(
      <>
        <OpenChat />
        <EditAIProfile profile={PROFILE} onModels={() => {}} onDone={() => {}} />
      </>,
      { wrapper: Providers },
    );
    await screen.findByText("Old model");

    await trigger();

    expect(await screen.findByText("New model")).toBeTruthy();
  });

  it("deletes the profile only once the dialog confirms", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { removeAiProfile, onDone } = await renderEdit();

    await fireEvent.press(screen.getByRole("button", { name: "Delete profile" }));
    await answer(alert, "Cancel");
    expect(removeAiProfile).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Delete profile" }));
    await answer(alert, "Delete");

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(JSON.parse(removeAiProfile.mock.calls[0][0])).toEqual({ id: PROFILE_ID });
  });

  it("stays on the profile and says why when deleting fails", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const removeAiProfile = jest.fn(() => Promise.reject({ tag: "App", inner: { code: "db.delete" } }));
    const { onDone } = await renderEdit({ removeAiProfile });

    await fireEvent.press(screen.getByRole("button", { name: "Delete profile" }));
    await answer(alert, "Delete");

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
});

import type { AIModel, AIProfile } from "@koloda/ai";
import { aiRuntimeAtom } from "@koloda/core-react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { queryProviders, renderWithQueries, returning } from "../test/cards";
import { AIProfileModels } from "./ai-profile-models";

const PROFILE_ID = "01900000-0000-7000-8000-000000000501";

function profile(whitelistModelIds?: string[], inputs: Partial<AIProfile> = {}) {
  return {
    ...inputs,
    id: PROFILE_ID,
    secrets: { provider: "openaiCompatible", baseUrl: "https://llm.example/v1", modelIds: ["alpha", "beta"] },
    hasSecrets: false,
    whitelistModelIds,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  } as unknown as AIProfile;
}

// WHY: a profile with its own model IDs lists them without asking a server (AI-PROVIDERS.md §Fetching), so the real
// runtime answers from the stubbed secrets read.
const SECRETS = { provider: "openaiCompatible", baseUrl: "https://llm.example/v1", modelIds: ["alpha", "beta"] };

async function renderModels(
  whitelistModelIds?: string[],
  getAiProfileSecrets = returning(SECRETS),
  inputs: Partial<AIProfile> = {},
) {
  const updateAiProfile = jest.fn((_data: string) => Promise.resolve("{}"));
  const onSaved = jest.fn();
  await renderWithQueries(<AIProfileModels profile={profile(whitelistModelIds, inputs)} onSaved={onSaved} />, {
    getAiProfileSecrets,
    updateAiProfile,
  });
  return { updateAiProfile, onSaved, getAiProfileSecrets };
}

describe("AIProfileModels", () => {
  it("saves the checked models as the allowlist once Selected is chosen", async () => {
    const { updateAiProfile, onSaved } = await renderModels();

    expect(await screen.findByRole("checkbox", { name: "alpha" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("radio", { name: "Selected" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "beta" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(JSON.parse(updateAiProfile.mock.calls[0][0])).toEqual({
      id: PROFILE_ID,
      whitelistModelIds: ["beta"],
      imageInputModelIds: [],
      pdfInputModelIds: [],
    });
  });

  it("removes the restriction when saved on All", async () => {
    const { updateAiProfile } = await renderModels(["alpha"]);

    await fireEvent.press(await screen.findByRole("radio", { name: "All" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateAiProfile).toHaveBeenCalled());
    expect(JSON.parse(updateAiProfile.mock.calls[0][0])).toEqual({
      id: PROFILE_ID,
      whitelistModelIds: null,
      imageInputModelIds: [],
      pdfInputModelIds: [],
    });
  });

  it("narrows the list by search", async () => {
    await renderModels();

    await screen.findByRole("checkbox", { name: "alpha" });
    await fireEvent.changeText(screen.getByLabelText("Search models"), "BET");

    expect(screen.queryByRole("checkbox", { name: "alpha" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "beta" })).toBeTruthy();
  });

  it("says a listing failed and lists the models after Try again", async () => {
    const getAiProfileSecrets = jest
      .fn()
      .mockRejectedValueOnce({ tag: "App", inner: { code: "db.get" } })
      .mockResolvedValue(JSON.stringify(SECRETS));
    await renderModels(undefined, getAiProfileSecrets);

    expect(await screen.findByText("The models could not be loaded.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("checkbox", { name: "alpha" })).toBeTruthy();
  });

  it("offers Accepts images and Accepts PDF off for a model whose input is unknown, and saves them", async () => {
    const { updateAiProfile } = await renderModels(undefined, returning(SECRETS), { pdfInputModelIds: ["beta"] });

    expect(await screen.findByRole("switch", { name: "alpha accepts images" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "alpha accepts PDF" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "beta accepts PDF" })).toBeChecked();
    await fireEvent(screen.getByRole("switch", { name: "alpha accepts images" }), "valueChange", true);
    await fireEvent(screen.getByRole("switch", { name: "beta accepts PDF" }), "valueChange", false);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateAiProfile).toHaveBeenCalled());
    expect(JSON.parse(updateAiProfile.mock.calls[0][0])).toEqual({
      id: PROFILE_ID,
      whitelistModelIds: null,
      imageInputModelIds: ["alpha"],
      pdfInputModelIds: [],
    });
  });

  it("offers no switch for an input the provider reports", async () => {
    const { store, Providers } = queryProviders({});
    const models = [
      { id: "known", name: "Known", has_image_input: false, has_pdf_input: true },
      { id: "half", name: "Half", has_image_input: true },
      { id: "other", name: "Other", has_pdf_input: false },
    ] as AIModel[];
    store.set(aiRuntimeAtom, { ...store.get(aiRuntimeAtom)!, listModels: async () => models });
    await render(<AIProfileModels profile={profile()} onSaved={jest.fn()} />, { wrapper: Providers });

    await screen.findByRole("checkbox", { name: "Known" });
    expect(screen.queryByRole("switch", { name: /^Known / })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Half accepts images" })).toBeNull();
    expect(screen.getByRole("switch", { name: "Half accepts PDF" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Other accepts images" })).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Other accepts PDF" })).toBeNull();
  });
});

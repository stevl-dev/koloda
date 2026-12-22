import { DEFAULT_CHAT_PROMPT_TEMPLATE } from "@koloda/ai";
import { langAtom } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { SettingsAssistant } from "./settings-assistant";

// The device's `ai` settings as the façade keeps them: a patch merges into them, and a read returns them.
function aiSettings(assistant?: object) {
  let saved: object | null = assistant ? { profiles: [], assistant } : null;
  return {
    getSettings: jest.fn(() => Promise.resolve(JSON.stringify(saved && { name: "ai", content: saved }))),
    patchSettings: jest.fn((data: string) => {
      saved = { profiles: [], ...saved, ...JSON.parse(data).content };
      return Promise.resolve(JSON.stringify({ name: "ai", content: saved }));
    }),
  };
}

function setup(facade: FakeFacadeOverrides) {
  activateLanguage("en");
  const store = createStore();
  store.set(langAtom, "en");
  const queries = createMobileQueries(fakeFacade(facade));
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  return () =>
    render(
      <Provider store={store}>
        <I18nProvider i18n={i18n}>
          <QueryClientProvider client={client}>
            <MobileQueriesContext.Provider value={queries}>
              <SettingsAssistant />
            </MobileQueriesContext.Provider>
          </QueryClientProvider>
        </I18nProvider>
      </Provider>,
    );
}

function savedAssistant(patchSettings: jest.Mock) {
  return JSON.parse(patchSettings.mock.calls[0]![0]).content.assistant;
}

describe("SettingsAssistant", () => {
  it("starts Custom from the built-in prompt, and saves the edit with a temperature in tenths", async () => {
    const settings = aiSettings();
    await setup(settings)();

    await fireEvent.press(await screen.findByRole("radio", { name: "Custom" }));
    expect(screen.getByLabelText("Custom prompt text")).toHaveDisplayValue(DEFAULT_CHAT_PROMPT_TEMPLATE);
    await fireEvent.changeText(screen.getByLabelText("Custom prompt text"), "Be brief.");
    await fireEvent.changeText(screen.getByLabelText("Temperature"), "0.66");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(settings.patchSettings).toHaveBeenCalledTimes(1));
    expect(savedAssistant(settings.patchSettings)).toEqual({
      chatPromptMode: "custom",
      chatPromptTemplate: "Be brief.",
      temperature: 0.7,
    });
  });

  it("keeps the custom prompt when the source goes back to Default", async () => {
    const settings = aiSettings({ chatPromptMode: "custom", chatPromptTemplate: "Mine", temperature: 0.2 });
    await setup(settings)();

    await fireEvent.press(await screen.findByRole("radio", { name: "Default" }));
    expect(screen.queryByLabelText("Custom prompt text")).toBeNull();
    expect(screen.getByText(DEFAULT_CHAT_PROMPT_TEMPLATE)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(settings.patchSettings).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole("radio", { name: "Custom" }));

    expect(savedAssistant(settings.patchSettings)).toEqual({
      chatPromptMode: "default",
      chatPromptTemplate: "Mine",
      temperature: 0.2,
    });
    expect(screen.getByLabelText("Custom prompt text")).toHaveDisplayValue("Mine");
  });

  it.each(["2.1", "-0.1"])("rejects a temperature of %s and writes nothing", async (typed) => {
    const settings = aiSettings();
    await setup(settings)();

    await fireEvent.changeText(await screen.findByLabelText("Temperature"), typed);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Temperature must be between 0 and 2")).toBeTruthy();
    expect(settings.patchSettings).not.toHaveBeenCalled();
  });

  it.each([
    { typed: "0.25", shown: "0.3" },
    { typed: "abc", shown: "1" },
  ])("shows $shown, the value Save writes, once $typed is typed and the field is left", async ({ typed, shown }) => {
    await setup(aiSettings({ chatPromptMode: "default", chatPromptTemplate: null, temperature: 1 }))();
    const field = await screen.findByLabelText("Temperature");

    await fireEvent.changeText(field, typed);
    expect(field).toHaveDisplayValue(typed);
    await fireEvent(field, "blur");

    expect(field).toHaveDisplayValue(shown);
  });

  // WHY: Save leaves the field focused, so no blur brings the saved value in.
  it("shows the saved temperature after Save", async () => {
    const settings = aiSettings({ chatPromptMode: "default", chatPromptTemplate: null, temperature: 1 });
    await setup(settings)();

    await fireEvent.changeText(await screen.findByLabelText("Temperature"), "0.25");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByLabelText("Temperature")).toHaveDisplayValue("0.3"));
    expect(savedAssistant(settings.patchSettings).temperature).toBe(0.3);
  });

  it("drops unsaved edits when the screen is left", async () => {
    const settings = aiSettings({ chatPromptMode: "default", chatPromptTemplate: null, temperature: 1 });
    const renderScreen = setup(settings);
    const first = await renderScreen();

    await fireEvent.changeText(await screen.findByLabelText("Temperature"), "1.5");
    first.unmount();
    await renderScreen();

    expect(await screen.findByLabelText("Temperature")).toHaveDisplayValue("1");
    expect(settings.patchSettings).not.toHaveBeenCalled();
  });
});

import { DARK_THEMES, LIGHT_THEMES } from "@koloda/app";
import { darkThemeAtom, langAtom, lightThemeAtom, schemeAtom, timeFormatAtom } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import { Text } from "react-native";
import { DARK_PALETTES, LIGHT_PALETTES, useAppColors } from "../colors";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage, useCatalogFollowsLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import { SettingsInterface } from "./settings-interface";

function Background() {
  useCatalogFollowsLanguage();
  return <Text testID="background">{useAppColors().background}</Text>;
}

async function renderSettings(patchSettings: NonNullable<FakeFacadeOverrides["patchSettings"]>, timeFormat = "locale") {
  activateLanguage("en");
  const store = createStore();
  store.set(langAtom, "en");
  store.set(schemeAtom, "light");
  store.set(lightThemeAtom, "github-light");
  store.set(darkThemeAtom, "github-dark");
  store.set(timeFormatAtom, timeFormat);
  const queries = createMobileQueries(fakeFacade({ patchSettings }));
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });

  await render(
    <Provider store={store}>
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <MobileQueriesContext.Provider value={queries}>
            <SettingsInterface />
            <Background />
          </MobileQueriesContext.Provider>
        </QueryClientProvider>
      </I18nProvider>
    </Provider>,
  );
}

describe("SettingsInterface", () => {
  it("saves only the chosen scheme and turns the app dark", async () => {
    const patchSettings = jest.fn((data: string) =>
      Promise.resolve(JSON.stringify({ name: "interface", content: JSON.parse(data).content })),
    );
    await renderSettings(patchSettings);

    await fireEvent.press(screen.getByRole("radio", { name: "Dark" }));

    expect(JSON.parse(patchSettings.mock.calls[0]![0])).toEqual({ name: "interface", content: { scheme: "dark" } });
    expect(screen.getByTestId("background")).toHaveTextContent("#0d1117");
  });

  it("shows the previous scheme again with the error when the save fails", async () => {
    await renderSettings(() => Promise.reject({ tag: "App", inner: { code: "db.update" } }));

    await fireEvent.press(screen.getByRole("radio", { name: "Dark" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Light" })).toBeSelected();
    expect(screen.getByTestId("background")).toHaveTextContent("#f6f8fa");
  });

  it("switches the text to the chosen language and saves it", async () => {
    const patchSettings = jest.fn((data: string) =>
      Promise.resolve(JSON.stringify({ name: "interface", content: JSON.parse(data).content })),
    );
    await renderSettings(patchSettings);

    await fireEvent.press(screen.getByRole("radio", { name: "Русский" }));

    expect(JSON.parse(patchSettings.mock.calls[0]![0])).toEqual({ name: "interface", content: { language: "ru" } });
    expect(await screen.findByText("Цветовая схема")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Тёмная" })).toBeTruthy();
  });

  it("saves a date preset and previews today's date in it", async () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 27, 9, 5) });
    const patchSettings = jest.fn((data: string) =>
      Promise.resolve(JSON.stringify({ name: "interface", content: JSON.parse(data).content })),
    );
    await renderSettings(patchSettings);

    await fireEvent.press(screen.getByRole("radio", { name: "dd.MM.yyyy" }));

    expect(JSON.parse(patchSettings.mock.calls[0]![0])).toEqual({
      name: "interface",
      content: { dateFormat: "dd.MM.yyyy" },
    });
    expect(screen.getByText("27.11.2026")).toBeTruthy();
    jest.useRealTimers();
  });

  it("rejects an invalid custom date pattern without saving it", async () => {
    const patchSettings = jest.fn((_data: string) => Promise.resolve("{}"));
    await renderSettings(patchSettings);

    await fireEvent.press(screen.getByRole("radio", { name: "Custom pattern" }));
    const input = screen.getByLabelText("Custom pattern");
    await fireEvent.changeText(input, "'unclosed");
    await fireEvent(input, "submitEditing");

    expect(screen.getByText("Invalid date format")).toBeTruthy();
    expect(patchSettings).not.toHaveBeenCalled();
  });

  it("shows a saved time pattern outside the presets as its own choice until another is picked", async () => {
    const patchSettings = jest.fn((data: string) =>
      Promise.resolve(JSON.stringify({ name: "interface", content: JSON.parse(data).content })),
    );
    await renderSettings(patchSettings, "HH:mm:ss");

    expect(screen.getByRole("radio", { name: "HH:mm:ss" })).toBeSelected();
    await fireEvent.press(screen.getByRole("radio", { name: "24-hour" }));

    expect(JSON.parse(patchSettings.mock.calls[0]![0]).content).toEqual({ timeFormat: "HH:mm" });
    expect(screen.queryByRole("radio", { name: "HH:mm:ss" })).toBeNull();
  });

  it("shows the chosen dark theme while the scheme is dark, and keeps it when the scheme turns light", async () => {
    const patchSettings = (data: string) =>
      Promise.resolve(JSON.stringify({ name: "interface", content: JSON.parse(data).content }));
    await renderSettings(patchSettings);

    await fireEvent.press(screen.getByRole("radio", { name: "Atom One Dark" }));
    expect(screen.getByTestId("background")).toHaveTextContent("#f6f8fa");
    await fireEvent.press(screen.getByRole("radio", { name: "Dark" }));
    expect(screen.getByTestId("background")).toHaveTextContent("#21252b");

    await fireEvent.press(screen.getByRole("radio", { name: "Light" }));
    expect(screen.getByTestId("background")).toHaveTextContent("#f6f8fa");
    expect(screen.getByRole("radio", { name: "Atom One Dark" })).toBeSelected();
  });
});

it("has a mobile palette for every theme the settings offer", () => {
  expect(Object.keys(LIGHT_PALETTES).sort()).toEqual(Object.keys(LIGHT_THEMES).sort());
  expect(Object.keys(DARK_PALETTES).sort()).toEqual(Object.keys(DARK_THEMES).sort());
});

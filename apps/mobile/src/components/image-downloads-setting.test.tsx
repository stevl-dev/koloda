import NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import { memoryPreferences } from "../test/memory-preferences";
import type { DownloadKind } from "../host/image-downloads";
import type { PreferencesStorage } from "../host/preferences";
import { ImageDownloadsSetting } from "./image-downloads-setting";

async function renderSetting(
  preferences: PreferencesStorage,
  syncSetImageDownloads = jest.fn(),
  kind: DownloadKind = "images",
) {
  activateLanguage("en");
  const queries = createMobileQueries(fakeFacade({ syncSetImageDownloads }), "/cache", () => preferences);
  await render(
    <I18nProvider i18n={i18n}>
      <MobileQueriesContext.Provider value={queries}>
        <ImageDownloadsSetting kind={kind} />
      </MobileQueriesContext.Provider>
    </I18nProvider>,
  );
}

describe("ImageDownloadsSetting", () => {
  it("offers the three choices with Always selected on a phone that never chose", async () => {
    await renderSetting(memoryPreferences());

    expect(screen.getByText("Download images")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Always", selected: true })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Not on mobile data", selected: false })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "When shown", selected: false })).toBeTruthy();
    expect(screen.getByText("Images download as soon as their cards arrive.")).toBeTruthy();
  });

  it("saves a new choice and reports it to the engine with the network", async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({ details: { isConnectionExpensive: false } } as NetInfoState);
    const preferences = memoryPreferences();
    const syncSetImageDownloads = jest.fn();
    await renderSetting(preferences, syncSetImageDownloads);

    await fireEvent.press(screen.getByRole("radio", { name: "When shown" }));

    expect(screen.getByRole("radio", { name: "When shown", selected: true })).toBeTruthy();
    expect(preferences.getItem("koloda:image-policy")).toBe("whenShown");
    expect(syncSetImageDownloads).toHaveBeenCalledWith(
      JSON.stringify({ policy: "whenShown", mediaPolicy: "unmetered", isMetered: false }),
    );
  });

  it("shows the choice a phone saved earlier", async () => {
    await renderSetting(memoryPreferences({ "koloda:image-policy": "unmetered" }));

    expect(screen.getByRole("radio", { name: "Not on mobile data", selected: true })).toBeTruthy();
  });
});

describe("ImageDownloadsSetting for audio and video", () => {
  it("offers the three choices with Not on mobile data selected on a phone that never chose", async () => {
    await renderSetting(memoryPreferences({ "koloda:image-policy": "always" }), jest.fn(), "media");

    expect(screen.getByText("Download audio and video")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Not on mobile data", selected: true })).toBeTruthy();
    expect(
      screen.getByText("Audio and video wait for a network that doesn't charge for data, such as Wi-Fi."),
    ).toBeTruthy();
  });

  it("saves its choice apart from the image setting", async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({ details: { isConnectionExpensive: true } } as NetInfoState);
    const preferences = memoryPreferences();
    const syncSetImageDownloads = jest.fn();
    await renderSetting(preferences, syncSetImageDownloads, "media");

    await fireEvent.press(screen.getByRole("radio", { name: "Always" }));

    expect(preferences.getItem("koloda:media-policy")).toBe("always");
    expect(preferences.getItem("koloda:image-policy")).toBeNull();
    expect(syncSetImageDownloads).toHaveBeenCalledWith(
      JSON.stringify({ policy: "always", mediaPolicy: "always", isMetered: true }),
    );
  });
});

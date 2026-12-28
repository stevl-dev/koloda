import { screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { fakeFacade } from "../test/fake-facade";
import type * as Preferences from "../test/memory-preferences";
import { renderWithQueries, returning } from "../test/cards";
import { Boot } from "./boot";

jest.mock("../host/background-sync", () => ({ registerBackgroundSync: () => Promise.resolve() }));
jest.mock("../../modules/koloda-secrets", () => ({ registerSecretVault: () => {}, clearSecretVault: () => {} }));
jest.mock("../host/preferences", () => {
  const preferences = jest.requireActual<typeof Preferences>("../test/memory-preferences").memoryPreferences();
  return { appPreferences: () => preferences };
});

describe("Boot", () => {
  it("runs the boot work once, though every query is invalidated after it", async () => {
    const getDbStatus = returning("ok");
    const getSettings = returning(null);
    const facade = fakeFacade({
      getDbStatus,
      getSettings,
      syncStart: returning({ state: { type: "idle" } }),
    });
    const { client } = await renderWithQueries(
      <Boot facade={facade}>
        <Text>The app</Text>
      </Boot>,
      { getSettings, sweepAttachments: () => {}, sweepConversationAttachments: () => {} },
    );
    await screen.findByText("The app");

    // What Add, Replace, and an accepted restore do.
    await client.invalidateQueries();

    expect(getDbStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The app")).toBeTruthy();
  });
});

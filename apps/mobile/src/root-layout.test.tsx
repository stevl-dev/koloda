import type * as KolodaApp from "@koloda/app";
import { screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import RootLayout from "./app/_layout";

jest.mock("./host/open-facade", () => ({
  openFacade: () => {
    const { AppError } = jest.requireActual<typeof KolodaApp>("@koloda/app");
    throw new AppError("unknown", "migration V3__decks.sql was changed after it was applied");
  },
}));

describe("RootLayout", () => {
  it("shows why the database could not open in place of the app", async () => {
    await renderRouter({ _layout: RootLayout, index: () => <Text>Lessons</Text> }, { initialUrl: "/" });

    expect(await screen.findByText("The app could not open its database.")).toBeTruthy();
    expect(screen.getByText("migration V3__decks.sql was changed after it was applied")).toBeTruthy();
    expect(screen.queryByText("Lessons")).toBeNull();
  });
});

import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import MoreLayout from "../app/(tabs)/more/_layout";
import MoreScreen from "../app/(tabs)/more/index";
import PresetsScreen from "../app/(tabs)/more/presets";
import TemplatesScreen from "../app/(tabs)/more/templates";
import { algorithm, queryProviders, returning, template } from "../test/cards";

describe("MoreList", () => {
  it.each([
    ["Presets", "Cramming"],
    ["Templates", "Vocabulary"],
  ])("opens %s, which lists them", async (row, title) => {
    const { Providers } = queryProviders({
      getAlgorithms: returning([algorithm({ title: "Cramming" })]),
      getTemplates: returning([template({ title: "Vocabulary" })]),
    });
    await renderRouter(
      {
        "more/_layout": MoreLayout,
        "more/index": MoreScreen,
        "more/presets": PresetsScreen,
        "more/templates": TemplatesScreen,
      },
      { initialUrl: "/more", wrapper: Providers },
    );

    await fireEvent.press(await screen.findByText(row));

    expect(await screen.findByText(title)).toBeTruthy();
  });
});

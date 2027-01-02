import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import { queryProviders } from "../test/cards";
import type * as HeaderButtonModule from "./header-button";
import { stackScreenOptions } from "./stack-screen-options";

// WHY: `jest-setup.ts` swaps this component for a stand-in in every suite; this one tests the real header.
const { HeaderButton } = jest.requireActual<typeof HeaderButtonModule>("./header-button");

const onSave = jest.fn();

function EditScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "Spanish" }} />
      <HeaderButton label="Save" onPress={onSave} />
    </>
  );
}

describe("The header on Android", () => {
  it("names the screen, holds its button, and goes back", async () => {
    const { Providers } = queryProviders({});
    const { getPathname } = await renderRouter(
      {
        _layout: () => <Stack screenOptions={stackScreenOptions} />,
        index: () => <Text>Decks</Text>,
        edit: EditScreen,
      },
      { initialUrl: "/", wrapper: Providers },
    );
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();

    await act(() => router.push("/edit"));
    expect(screen.getByRole("header", { name: "Spanish" })).toBeTruthy();
    // WHY: the stack also mounts the button in the system's own bar, which a header the app draws keeps hidden.
    await fireEvent.press(screen.getAllByRole("button", { name: "Save" })[0]!);
    expect(onSave).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole("button", { name: "Back" }));
    expect(getPathname()).toBe("/");
  });
});

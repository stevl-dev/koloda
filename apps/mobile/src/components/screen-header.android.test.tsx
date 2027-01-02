import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { DeviceEventEmitter, KeyboardAvoidingView, Text } from "react-native";
import { queryProviders } from "../test/cards";
import type * as HeaderButtonModule from "./header-button";
import { stackScreenOptions } from "./stack-screen-options";
import { useKeyboardOffset } from "./use-keyboard-offset";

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

function FormScreen() {
  return <KeyboardAvoidingView testID="form" behavior="padding" keyboardVerticalOffset={useKeyboardOffset()} />;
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

  it("leaves a form to pad itself by the keyboard's height alone", async () => {
    const { Providers } = queryProviders({});
    await renderRouter(
      { _layout: () => <Stack screenOptions={stackScreenOptions} />, index: FormScreen },
      { initialUrl: "/", wrapper: Providers },
    );
    const form = screen.getByTestId("form");
    const [header] = form.parent!.children;

    // A window 800 high: the header is in the same container as the form, so the form starts where the header ends.
    await fireEvent(header as typeof form, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 85 } },
    });
    await fireEvent(form, "layout", {
      nativeEvent: { layout: { x: 0, y: 85, width: 400, height: 715 } },
      persist: () => {},
    });
    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidShow", { endCoordinates: { screenY: 500, height: 300 } });
    });

    expect(form).toHaveStyle({ paddingBottom: 300 });
  });
});

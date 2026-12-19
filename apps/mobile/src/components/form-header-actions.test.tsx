import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useState } from "react";
import type { ReactNode } from "react";
import { ActionSheetIOS, Alert, Platform, Text, TextInput } from "react-native";
import { activateLanguage } from "../i18n";
import type * as FormHeaderActionsModule from "./form-header-actions";

// WHY: `jest-setup.ts` swaps this component for a stand-in in every suite; this one tests the real leave guard.
const { FormHeaderActions } = jest.requireActual<typeof FormHeaderActionsModule>("./form-header-actions");

function EditScreen() {
  const [title, setTitle] = useState("Spanish");
  return (
    <>
      <TextInput accessibilityLabel="Title" value={title} onChangeText={setTitle} />
      <FormHeaderActions saveLabel="Save" isDirty={title !== "Spanish"} isSubmitting={false} onSave={() => {}} />
    </>
  );
}

type WrapperProps = {
  children: ReactNode;
};

function Wrapper({ children }: WrapperProps) {
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>;
}

async function openEditScreen() {
  activateLanguage("en");
  const view = await renderRouter(
    { _layout: () => <Stack />, index: () => <Text>Decks</Text>, edit: EditScreen },
    { initialUrl: "/", wrapper: Wrapper },
  );
  await act(() => router.push("/edit"));
  return view;
}

describe("FormHeaderActions", () => {
  afterEach(() => jest.restoreAllMocks());

  it("leaves an untouched form without asking", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    const { getPathname } = await openEditScreen();

    await act(() => router.back());

    expect(getPathname()).toBe("/");
    expect(alert).not.toHaveBeenCalled();
    expect(sheet).not.toHaveBeenCalled();
  });

  it("asks on iOS before leaving unsaved edits, stays on Keep, and leaves on Discard", async () => {
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions").mockImplementation(() => {});
    const { getPathname } = await openEditScreen();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Italian");

    await act(() => router.back());
    expect(sheet).toHaveBeenCalledTimes(1);
    const [options, onChoice] = sheet.mock.lastCall!;
    expect(options).toMatchObject({ options: ["Discard Changes", "Keep Editing"], destructiveButtonIndex: 0 });
    await act(() => onChoice(1));
    expect(getPathname()).toBe("/edit");
    expect(screen.getByDisplayValue("Italian")).toBeTruthy();

    await act(() => router.back());
    await act(() => sheet.mock.lastCall![1](0));
    expect(getPathname()).toBe("/");
  });

  it("asks on Android before leaving unsaved edits, stays on Keep, and leaves on Discard", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { getPathname } = await openEditScreen();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Italian");

    await act(() => router.back());
    expect(alert).toHaveBeenCalledTimes(1);
    const press = (text: string) => alert.mock.lastCall![2]!.find((button) => button.text === text)!.onPress?.();
    await act(() => press("Keep Editing"));
    expect(getPathname()).toBe("/edit");

    await act(() => router.back());
    await act(() => press("Discard Changes"));
    expect(getPathname()).toBe("/");
  });
});

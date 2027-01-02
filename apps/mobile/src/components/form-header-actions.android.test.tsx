import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useState } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo, Text, TextInput } from "react-native";
import { activateLanguage } from "../i18n";
import type * as FormHeaderActionsModule from "./form-header-actions";
import { SheetHost } from "./sheet-host";
import { stackScreenOptions } from "./stack-screen-options";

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
  return (
    <I18nProvider i18n={i18n}>
      <SheetHost>{children}</SheetHost>
    </I18nProvider>
  );
}

async function openEditScreen() {
  activateLanguage("en");
  const view = await renderRouter(
    {
      _layout: () => <Stack screenOptions={stackScreenOptions} />,
      index: () => <Text>Decks</Text>,
      edit: EditScreen,
    },
    { initialUrl: "/", wrapper: Wrapper },
  );
  await act(() => router.push("/edit"));
  return view;
}

describe("FormHeaderActions on Android", () => {
  it("leaves an untouched form without asking", async () => {
    const { getPathname } = await openEditScreen();

    await act(() => router.back());

    expect(getPathname()).toBe("/");
    expect(screen.queryByText("Discard your unsaved changes?")).toBeNull();
  });

  it("asks before leaving unsaved edits, stays on Keep editing, and leaves on Discard changes", async () => {
    const { getPathname } = await openEditScreen();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Italian");

    await act(() => router.back());
    expect(screen.getByText("Discard your unsaved changes?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep editing" }));
    expect(getPathname()).toBe("/edit");
    expect(screen.getByDisplayValue("Italian")).toBeTruthy();

    await act(() => router.back());
    await fireEvent.press(screen.getByRole("button", { name: "Discard changes" }));
    expect(getPathname()).toBe("/");
  });

  it("returns a screen reader to the header's Back once the edits are kept", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
    await openEditScreen();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Italian");
    focus.mockClear();

    await fireEvent.press(screen.getByRole("button", { name: "Back" }), {
      currentTarget: { isBack: true, isConnected: true },
    });
    await fireEvent.press(screen.getByRole("button", { name: "Keep editing" }));
    await act(async () => void jest.advanceTimersByTime(100));

    expect(focus.mock.calls.filter(([control]) => "isBack" in control)).toHaveLength(1);
  });
});

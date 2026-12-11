import { DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import type { TypedAnswerSettings } from "@koloda/app";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { render, screen } from "@testing-library/react-native";
import { activateLanguage } from "../i18n";
import { TypedAnswer } from "./typed-answer";

async function renderResult(userValue: string, value: string, options: Partial<TypedAnswerSettings> = {}) {
  activateLanguage("en");
  await render(
    <I18nProvider i18n={i18n}>
      <TypedAnswer
        fieldTitle="Back"
        value={value}
        userValue={userValue}
        options={{ ...DEFAULT_LEARNING_SETTINGS.typedAnswer, ...options }}
        isSubmitted
        isFirstInput={false}
        onChange={() => {}}
        onSubmit={() => {}}
      />
    </I18nProvider>,
  );
}

describe("TypedAnswer", () => {
  // WHY: Android draws no line style, so the line itself or a background is what tells the marks apart.
  it.each([
    { name: "missing", userValue: "Pari", text: "s", style: { backgroundColor: expect.any(String) } },
    { name: "extra", userValue: "Parris", text: "r", style: { textDecorationLine: "line-through" } },
    { name: "wrong", userValue: "Peris", text: "e", style: { textDecorationLine: "underline" } },
  ])("marks a $name character", async ({ userValue, text, style }) => {
    await renderResult(userValue, "Paris");

    expect(screen.getByText(text)).toHaveStyle(style);
  });

  it("marks nothing when the diff is off", async () => {
    await renderResult("Pari", "Paris", { diff: "off" });

    expect(screen.getByText("Pari")).toBeTruthy();
    expect(screen.queryByText("s")).toBeNull();
  });

  it.each([
    { name: "a blank answer", userValue: "", value: "Paris" },
    { name: "an empty correct value", userValue: "Paris", value: "" },
  ])("shows the empty label for $name", async ({ userValue, value }) => {
    await renderResult(userValue, value);

    expect(screen.getByText("empty")).toBeTruthy();
    expect(screen.getByText("Paris")).toBeTruthy();
  });
});

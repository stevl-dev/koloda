import type { ResolvedLearningSettings } from "@koloda/app";
import { langAtom } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { createStore, Provider } from "jotai";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import type { FormHeaderActionsProps } from "./form-header-actions";
import { SettingsLearning } from "./settings-learning";

// WHY: the header's Save button and the leave guard need the stack navigator, which these tests lack; the stand-in
// draws Save as a plain button with the same enabled state.
jest.mock("./form-header-actions", () => {
  const { createElement } = require("react");
  const { Pressable, Text } = require("react-native");
  return {
    FormHeaderActions: ({ saveLabel, isDirty, isSubmitting, onSave }: FormHeaderActionsProps) =>
      createElement(
        Pressable,
        { accessibilityRole: "button", disabled: !isDirty || isSubmitting, onPress: onSave },
        createElement(Text, null, saveLabel),
      ),
  };
});

const SAVED: ResolvedLearningSettings = {
  defaults: { algorithm: "01900000-0000-7000-8000-000000000301", template: "01900000-0000-7000-8000-000000000201" },
  dailyLimits: {
    total: 100,
    untouched: { value: 20, counts: true },
    learn: { value: null, counts: false },
    review: { value: 80, counts: true },
  },
  dayStartsAt: "04:00",
  learnAheadLimit: [0, 30],
  typedAnswer: {
    diff: "character",
    matchCase: false,
    matchAccents: true,
    matchPunctuation: true,
    matchInnerWhitespace: true,
  },
};

const OTHER_ALGORITHM = "01900000-0000-7000-8000-000000000302";
const OTHER_TEMPLATE = "01900000-0000-7000-8000-000000000202";

function echo(data: string) {
  return Promise.resolve(JSON.stringify({ name: "learning", content: JSON.parse(data).content }));
}

async function renderForm(setSettings: NonNullable<FakeFacadeOverrides["setSettings"]>) {
  activateLanguage("en");
  const store = createStore();
  store.set(langAtom, "en");
  const getAlgorithms = () =>
    Promise.resolve(
      JSON.stringify([
        { id: SAVED.defaults.algorithm, title: "FSRS" },
        { id: OTHER_ALGORITHM, title: "Cramming" },
      ]),
    );
  const getTemplates = () =>
    Promise.resolve(
      JSON.stringify([
        { id: SAVED.defaults.template, title: "Vocabulary" },
        { id: OTHER_TEMPLATE, title: "Cloze" },
      ]),
    );
  const queries = createMobileQueries(fakeFacade({ setSettings, getAlgorithms, getTemplates }), "/cache");
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });

  await render(
    <Provider store={store}>
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <MobileQueriesContext.Provider value={queries}>
            <SettingsLearning data={SAVED} />
          </MobileQueriesContext.Provider>
        </QueryClientProvider>
      </I18nProvider>
    </Provider>,
  );
}

describe("SettingsLearning", () => {
  it("saves a changed limit with the defaults as they were", async () => {
    const setSettings = jest.fn(echo);
    await renderForm(setSettings);

    await fireEvent.changeText(screen.getByLabelText("New"), "30");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    const { content } = JSON.parse(setSettings.mock.calls[0]![0]);
    expect(content.dailyLimits.untouched).toEqual({ value: 30, counts: true });
    expect(content.defaults).toEqual(SAVED.defaults);
  });

  it("saves the typed-answer options the user chose", async () => {
    const setSettings = jest.fn(echo);
    await renderForm(setSettings);

    await fireEvent.press(screen.getByRole("radio", { name: "By word" }));
    await fireEvent(screen.getByLabelText("Letter case"), "valueChange", true);
    await fireEvent(screen.getByLabelText("Punctuation"), "valueChange", false);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(setSettings).toHaveBeenCalled());
    const { content } = JSON.parse(setSettings.mock.calls[0]![0]);
    expect(content.typedAnswer).toEqual({
      ...SAVED.typedAnswer,
      diff: "word",
      matchCase: true,
      matchPunctuation: false,
    });
  });

  it("saves the default preset and template the user chose", async () => {
    const setSettings = jest.fn(echo);
    await renderForm(setSettings);

    await fireEvent.press(await screen.findByRole("radio", { name: "Cramming" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Cloze" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(setSettings).toHaveBeenCalled());
    const { content } = JSON.parse(setSettings.mock.calls[0]![0]);
    expect(content.defaults).toEqual({ algorithm: OTHER_ALGORITHM, template: OTHER_TEMPLATE });
    expect(content.dailyLimits).toEqual(SAVED.dailyLimits);
  });

  it("rejects a counted limit above Total and writes nothing", async () => {
    const setSettings = jest.fn(echo);
    await renderForm(setSettings);

    await fireEvent.changeText(screen.getByLabelText("New"), "101");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("New can't be more than total")).toBeTruthy();
    expect(setSettings).not.toHaveBeenCalled();
  });

  it("fills in the first-setup number when Unlimited turns off on a cap that had none", async () => {
    await renderForm(jest.fn(echo));

    await fireEvent(screen.getByLabelText("Learn unlimited"), "valueChange", false);

    expect(screen.getByLabelText("Learn")).toHaveDisplayValue("200");
  });

  it("enables Save only once a field changes", async () => {
    await renderForm(jest.fn(echo));

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Minutes"), "45");

    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

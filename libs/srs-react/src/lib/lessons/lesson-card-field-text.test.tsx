import type { TypedAnswerSettings } from "@koloda/app";
import { queriesAtom } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { createQueryClient, testId } from "../../test/test-helpers";
import { LessonCardFieldText } from "./lesson-card-field-text";

i18n.loadAndActivate({ locale: "en", messages: {} });

const LEARNING_KEY = ["settings", "learning"];

type RenderTypeFieldOptions = {
  value?: string;
  userValue?: string;
  isSubmitted?: boolean;
  onSubmit?: () => void;
  typedAnswer?: Partial<TypedAnswerSettings>;
};

function renderTypeField({
  value = "",
  userValue = "",
  isSubmitted = false,
  onSubmit = vi.fn(),
  typedAnswer,
}: RenderTypeFieldOptions) {
  const learning = typedAnswer ? { content: { typedAnswer } } : null;
  const queryClient = createQueryClient();
  // WHY: the settings are in the cache before render, so the result shows them on its first paint.
  queryClient.setQueryData(LEARNING_KEY, learning);
  const store = createStore();
  store.set(queriesAtom, {
    getSettingsQuery: () => ({ queryKey: LEARNING_KEY, queryFn: () => learning }),
  } as unknown as Queries);

  return render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <I18nProvider i18n={i18n}>
          <LessonCardFieldText
            value={value}
            operation="type"
            fieldId={testId(11)}
            fieldTitle="Answer"
            userValue={userValue}
            isSubmitted={isSubmitted}
            isFirstInput
            onFormChange={() => {}}
            onSubmit={onSubmit}
          />
        </I18nProvider>
      </JotaiProvider>
    </QueryClientProvider>,
  );
}

describe("LessonCardFieldText", () => {
  // WHY: which answers match is pinned in `@koloda/srs` (`diffTypedAnswer`); this checks that the view follows it.
  it.each([
    { userValue: "  PARIS \n", value: "Paris", isMatch: true },
    { userValue: "Lyon", value: "Paris", isMatch: false },
  ])("shows the correct value only on a miss: $userValue against $value", ({ userValue, value, isMatch }) => {
    renderTypeField({ value, userValue, isSubmitted: true });

    expect(screen.queryByText(value.trim()) !== null).toBe(!isMatch);
  });

  it("compares under the learning settings", () => {
    renderTypeField({ value: "Paris", userValue: "paris", isSubmitted: true, typedAnswer: { matchCase: true } });

    expect(screen.getByText("Paris")).toBeTruthy();
  });

  it.each([
    { name: "missing", userValue: "Pari", tag: "ins", text: "s" },
    { name: "extra", userValue: "Parris", tag: "del", text: "r" },
    { name: "wrong", userValue: "Peris", tag: "u", text: "e" },
  ])("marks a $name character", ({ userValue, tag, text }) => {
    const { container } = renderTypeField({ value: "Paris", userValue, isSubmitted: true });

    const marks = container.querySelectorAll("ins, del, u");
    expect([...marks].map((mark) => [mark.tagName.toLowerCase(), mark.textContent])).toEqual([[tag, text]]);
  });

  it("marks nothing when the diff is off", () => {
    const { container } = renderTypeField({
      value: "Paris",
      userValue: "Pari",
      isSubmitted: true,
      typedAnswer: { diff: "off" },
    });

    expect(container.querySelector("ins, del, u")).toBeNull();
    expect(screen.getByText("Pari")).toBeTruthy();
  });

  it.each([
    { name: "a blank answer", userValue: " ", value: "Paris", shown: "Paris" },
    { name: "an empty correct value", userValue: "Paris", value: "", shown: "Paris" },
  ])("shows the empty label for $name", ({ userValue, value, shown }) => {
    renderTypeField({ value, userValue, isSubmitted: true });

    expect(screen.getByText("lesson.typed-answer.empty")).toBeTruthy();
    expect(screen.getByText(shown)).toBeTruthy();
  });

  it("submits on a bare Enter and not on Shift+Enter", () => {
    const onSubmit = vi.fn();
    renderTypeField({ onSubmit });
    const input = screen.getByLabelText("Answer");

    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});

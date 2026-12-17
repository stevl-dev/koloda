import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CardTagsField } from "./card-tags-field";

i18n.loadAndActivate({ locale: "en", messages: {} });

const LIBRARY = ["Japanese", "japanese::grammar", "verbs"];

function Harness({ initial, onSubmit }: { initial: string[]; onSubmit: () => void }) {
  const [tags, setTags] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <CardTagsField value={tags} onChange={setTags} suggestions={LIBRARY} />
      <output aria-label="tags">{JSON.stringify(tags)}</output>
    </form>
  );
}

function setup(initial: string[] = []) {
  const onSubmit = vi.fn();
  render(
    <I18nProvider i18n={i18n}>
      <Harness initial={initial} onSubmit={onSubmit} />
    </I18nProvider>,
  );
  return { onSubmit, input: screen.getByRole("combobox", { name: "card.tags.label" }) };
}

function shown() {
  return JSON.parse(screen.getByLabelText("tags").textContent ?? "[]") as string[];
}

function type(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

describe("CardTagsField", () => {
  it("adds a tag when a space ends it, and keeps typing the next", () => {
    const { input } = setup();
    type(input, "verbs ir");

    expect(shown()).toEqual(["verbs"]);
    expect(input).toHaveProperty("value", "ir");
  });

  it("adds every tag of pasted text, dropping duplicates by the library rules", () => {
    const { input } = setup(["Verbs"]);
    type(input, "  ::grammar:: verbs  new ");

    expect(shown()).toEqual(["Verbs", "grammar", "new"]);
    expect(input).toHaveProperty("value", "");
  });

  it("adds the typed tag on Enter without submitting the form", () => {
    const { input, onSubmit } = setup();
    type(input, "nouns");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(shown()).toEqual(["nouns"]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("adds the typed tag when the input loses focus", () => {
    const { input } = setup();
    act(() => input.focus());
    type(input, "nouns");
    act(() => input.blur());

    expect(shown()).toEqual(["nouns"]);
  });

  it("suggests library tags that start with the typed text and are not on the entry yet", () => {
    const { input } = setup(["Japanese"]);
    act(() => input.focus());
    type(input, "jap");

    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["japanese::grammar"]);
  });

  it("adds a picked suggestion in its library spelling", () => {
    const { input } = setup();
    act(() => input.focus());
    type(input, "VER");
    fireEvent.click(screen.getByRole("option", { name: "verbs" }));

    expect(shown()).toEqual(["verbs"]);
    expect(input).toHaveProperty("value", "");
  });

  it("removes a tag with its remove button", () => {
    setup(["verbs", "nouns"]);
    fireEvent.click(screen.getByRole("button", { name: "card.tags.remove verbs" }));

    expect(shown()).toEqual(["nouns"]);
  });

  it("removes the last tag on Backspace in an empty input", () => {
    const { input } = setup(["verbs", "nouns"]);
    fireEvent.keyDown(input, { key: "Backspace" });

    expect(shown()).toEqual(["verbs"]);
  });
});

import type { LessonDeck, LessonsResult } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it } from "vitest";
import { testId } from "../../test/test-helpers";
import { collapsedDecksAtom } from "../decks/deck-tree-list";
import { LessonsList } from "./lessons-list";

i18n.loadAndActivate({ locale: "en", messages: {} });

const LANGUAGES = testId(1);
const SPANISH = testId(2);
const MUSIC = testId(3);

const deck = (id: string, title: string, parentId: string | null): LessonDeck => ({
  id,
  title,
  parentId,
  untouched: 1,
  learn: 0,
  review: 0,
  total: 1,
});

// Listed by title, as the repos give them.
const DATA: LessonsResult = {
  total: { untouched: 3, learn: 0, review: 0, total: 3 },
  decks: [deck(LANGUAGES, "Languages", null), deck(MUSIC, "Music", null), deck(SPANISH, "Spanish", LANGUAGES)],
  tags: [],
  nextDueAt: null,
};

function renderList(store = createStore()) {
  render(
    <I18nProvider i18n={i18n}>
      <JotaiProvider store={store}>
        <LessonsList data={DATA} />
      </JotaiProvider>
    </I18nProvider>,
  );
  return store;
}

const titles = () =>
  screen.getAllByText(/^(lessons\.table\.columns\.title\.all|Languages|Spanish|Music)$/).map((row) => row.textContent);

describe("LessonsList", () => {
  it("lists the all-decks row, then each deck under its parent", () => {
    renderList();

    expect(titles()).toEqual(["lessons.table.columns.title.all", "Languages", "Spanish", "Music"]);
  });

  it("collapses a deck's subdecks in the device's shared collapsed set", () => {
    const store = renderList();
    const languages = screen.getByRole("button", { name: "Languages" });
    expect(languages.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(languages);

    expect(titles()).toEqual(["lessons.table.columns.title.all", "Languages", "Music"]);
    expect(store.get(collapsedDecksAtom)).toEqual([LANGUAGES]);
  });

  it("opens with the decks the deck list collapsed", () => {
    const store = createStore();
    store.set(collapsedDecksAtom, [LANGUAGES]);
    renderList(store);

    expect(titles()).toEqual(["lessons.table.columns.title.all", "Languages", "Music"]);
  });
});

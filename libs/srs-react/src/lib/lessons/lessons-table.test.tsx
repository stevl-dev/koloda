import type { LessonDeck, LessonsResult } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it } from "vitest";
import { testId } from "../../test/test-helpers";
import { collapsedDecksAtom } from "../decks/deck-tree-list";
import { LessonsTable, toLessonTreeRows } from "./lessons-table";

i18n.loadAndActivate({ locale: "en", messages: {} });

const LANGUAGES = testId(1);
const SPANISH = testId(2);
const MUSIC = testId(3);

const deck = (id: string, title: string, parentId: string | null, total: number): LessonDeck => ({
  id,
  title,
  parentId,
  untouched: total,
  learn: 0,
  review: 0,
  total,
});

const DATA: LessonsResult = {
  total: { untouched: 5, learn: 0, review: 0, total: 5 },
  decks: [deck(LANGUAGES, "Languages", null, 3), deck(MUSIC, "Music", null, 2), deck(SPANISH, "Spanish", LANGUAGES, 2)],
  tags: [],
  nextDueAt: null,
};

function renderTable(store = createStore()) {
  render(
    <I18nProvider i18n={i18n}>
      <JotaiProvider store={store}>
        <LessonsTable data={DATA} />
      </JotaiProvider>
    </I18nProvider>,
  );
  return store;
}

describe("toLessonTreeRows", () => {
  it("puts the all-decks row first, then each deck under its parent", () => {
    const rows = toLessonTreeRows(DATA, new Set());

    expect(rows.map(({ id, depth }) => [id, depth])).toEqual([
      [null, 0],
      [LANGUAGES, 0],
      [SPANISH, 1],
      [MUSIC, 0],
    ]);
    expect(rows[1]).toMatchObject({ hasChildren: true, isCollapsed: false });
  });

  it("leaves out the subdecks of a collapsed deck", () => {
    const rows = toLessonTreeRows(DATA, new Set([LANGUAGES]));

    expect(rows.map(({ id }) => id)).toEqual([null, LANGUAGES, MUSIC]);
    expect(rows[1]).toMatchObject({ isCollapsed: true });
  });

  it("lists every deck flat for a sort by column", () => {
    const rows = toLessonTreeRows(DATA, null);

    expect(rows.map(({ id, depth }) => [id, depth])).toEqual([
      [null, 0],
      [LANGUAGES, 0],
      [MUSIC, 0],
      [SPANISH, 0],
    ]);
  });
});

describe("LessonsTable", () => {
  it("collapses a deck's subdecks in the device's shared collapsed set", () => {
    const store = renderTable();
    expect(screen.getByText("Spanish")).toBeTruthy();

    const languages = screen.getByRole("button", { name: "Languages" });
    expect(languages.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(languages);

    expect(screen.queryByText("Spanish")).toBeNull();
    expect(store.get(collapsedDecksAtom)).toEqual([LANGUAGES]);
  });

  it("opens with the decks the deck list collapsed", () => {
    const store = createStore();
    store.set(collapsedDecksAtom, [LANGUAGES]);
    renderTable(store);

    expect(screen.queryByText("Spanish")).toBeNull();
    expect(screen.getByRole("button", { name: "Languages" }).getAttribute("aria-expanded")).toBe("false");
  });
});

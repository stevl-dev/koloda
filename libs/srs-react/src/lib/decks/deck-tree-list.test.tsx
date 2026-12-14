import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { beforeEach, describe, expect, it } from "vitest";
import { createDeck, testId } from "../../test/test-helpers";
import { DeckTreeList } from "./deck-tree-list";

i18n.loadAndActivate({ locale: "en", messages: {} });

const LANGUAGES = testId(1);
const ROMANCE = testId(2);
const SPANISH = testId(3);
const MUSIC = testId(4);

// Listed by title, as the repos give them.
const DECKS = [
  createDeck({ id: LANGUAGES, title: "Languages" }),
  createDeck({ id: MUSIC, title: "Music" }),
  createDeck({ id: ROMANCE, title: "Romance", parentId: LANGUAGES }),
  createDeck({ id: SPANISH, title: "Spanish", parentId: ROMANCE }),
];

function renderList(decks = DECKS) {
  render(
    <I18nProvider i18n={i18n}>
      <JotaiProvider store={createStore()}>
        <DeckTreeList decks={decks} renderLink={(deck) => <a href={`#${deck.id}`}>{deck.title}</a>} />
      </JotaiProvider>
    </I18nProvider>,
  );
}

const titles = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("DeckTreeList", () => {
  beforeEach(() => localStorage.clear());

  it("lists each deck under its parent, siblings in list order", () => {
    renderList();

    expect(titles()).toEqual(["Languages", "Romance", "Spanish", "Music"]);
  });

  it("collapses a deck's subdecks at every depth and expands them again", () => {
    renderList();
    const collapse = screen.getByRole("button", { name: "deck-tree.collapse Languages" });
    expect(collapse.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(collapse);

    expect(titles()).toEqual(["Languages", "Music"]);
    const expand = screen.getByRole("button", { name: "deck-tree.expand Languages" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(expand);

    expect(titles()).toEqual(["Languages", "Romance", "Spanish", "Music"]);
  });

  it("keeps collapsed decks on this device", () => {
    renderList();

    fireEvent.click(screen.getByRole("button", { name: "deck-tree.collapse Romance" }));

    expect(JSON.parse(localStorage.getItem("decks-collapsed") ?? "null")).toEqual([ROMANCE]);
  });

  it("offers a toggle only on a deck with subdecks", () => {
    renderList();

    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "deck-tree.collapse Languages",
      "deck-tree.collapse Romance",
    ]);
  });

  it("lists a flat library with no toggles", () => {
    renderList([createDeck({ id: MUSIC, title: "Music" })]);

    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});

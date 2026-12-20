import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { createDeck, testId } from "../../test/test-helpers";
import { DeckTreeList, dropMove, TOP_LEVEL_DROP } from "./deck-tree-list";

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

function renderList(decks = DECKS, onMove?: ComponentProps<typeof DeckTreeList>["onMove"]) {
  render(
    <I18nProvider i18n={i18n}>
      <JotaiProvider store={createStore()}>
        <DeckTreeList decks={decks} renderLink={(deck) => <a href={`#${deck.id}`}>{deck.title}</a>} onMove={onMove} />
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

  it("tells assistive technology each deck's level", () => {
    renderList();

    const levels = screen.getAllByRole("listitem").map((item) => [item.textContent, item.getAttribute("aria-level")]);
    expect(levels).toEqual([
      ["Languages", "1"],
      ["Romance", "2"],
      ["Spanish", "3"],
      ["Music", "1"],
    ]);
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

  it("adds no tab stop or button of its own to a draggable row", async () => {
    renderList(DECKS, () => {});
    // WHY: dnd-kit writes a draggable's attributes on its scheduler's next animation frame.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const extraTabStops = [...document.querySelectorAll<HTMLElement>("[tabindex]")].filter(
      (element) => element.tabIndex >= 0 && !element.matches("a, button"),
    );
    expect(extraTabStops).toEqual([]);
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "deck-tree.collapse Languages",
      "deck-tree.collapse Romance",
    ]);
  });

  it("shows no top-level drop area while nothing drags", () => {
    render(
      <I18nProvider i18n={i18n}>
        <JotaiProvider store={createStore()}>
          <DeckTreeList
            decks={DECKS}
            renderLink={(deck) => <a href={`#${deck.id}`}>{deck.title}</a>}
            onMove={() => {}}
          />
        </JotaiProvider>
      </I18nProvider>,
    );

    expect(screen.queryByText("deck-tree.drop-top-level")).toBeNull();
    expect(titles()).toEqual(["Languages", "Romance", "Spanish", "Music"]);
  });
});

describe("dropMove", () => {
  const deckOf = (id: string) => DECKS.find((deck) => deck.id === id);

  it("moves a deck dropped on another deck under it", () => {
    expect(dropMove(DECKS, SPANISH, MUSIC)).toEqual({ deck: deckOf(SPANISH), parentId: MUSIC });
  });

  it("moves a deck dropped on the top-level area to the top level", () => {
    expect(dropMove(DECKS, ROMANCE, TOP_LEVEL_DROP)).toEqual({ deck: deckOf(ROMANCE), parentId: null });
  });

  it("refuses a drop on the deck itself or below it", () => {
    expect(dropMove(DECKS, ROMANCE, ROMANCE)).toBeUndefined();
    expect(dropMove(DECKS, LANGUAGES, SPANISH)).toBeUndefined();
  });
});

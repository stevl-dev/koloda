import { describe, expect, it } from "vitest";
import { buildDeckTree, deckDropParent, deckPath, deckSubtreeIds, deckTreeRows } from "./deck-tree";

const deck = (id: string, parentId: string | null = null) => ({ id, title: id.toUpperCase(), parentId });

// Listed by title, as the repos give them.
const DECKS = [
  deck("languages"),
  deck("music"),
  deck("romance", "languages"),
  deck("spanish", "romance"),
  deck("french", "romance"),
  deck("jazz", "music"),
];

const shape = (rows: ReturnType<typeof deckTreeRows>) =>
  rows.map((row) => `${"  ".repeat(row.depth)}${row.deck.id}${row.isCollapsed ? " +" : ""}`);

describe("buildDeckTree", () => {
  it("nests decks under their parents and keeps the list order among siblings", () => {
    const rows = deckTreeRows(buildDeckTree(DECKS), new Set());

    expect(shape(rows)).toEqual(["languages", "  romance", "    spanish", "    french", "music", "  jazz"]);
    expect(rows.map((row) => row.hasChildren)).toEqual([true, true, false, false, true, false]);
  });

  it("puts a deck whose parent is not listed at the root", () => {
    const rows = deckTreeRows(buildDeckTree([deck("spanish", "romance"), deck("music")]), new Set());

    expect(shape(rows)).toEqual(["spanish", "music"]);
  });

  it("gives an empty list no rows", () => {
    expect(deckTreeRows(buildDeckTree([]), new Set())).toEqual([]);
  });
});

describe("deckTreeRows", () => {
  it("leaves out the decks under a collapsed deck, at every depth", () => {
    const rows = deckTreeRows(buildDeckTree(DECKS), new Set(["romance", "music"]));

    expect(shape(rows)).toEqual(["languages", "  romance +", "music +"]);
  });

  it("ignores a collapsed id that has no subdecks", () => {
    const rows = deckTreeRows(buildDeckTree(DECKS), new Set(["jazz"]));

    expect(rows.find((row) => row.deck.id === "jazz")?.isCollapsed).toBe(false);
  });
});

describe("deckSubtreeIds", () => {
  it("holds the deck and every deck below it", () => {
    expect(deckSubtreeIds(DECKS, "languages")).toEqual(new Set(["languages", "romance", "spanish", "french"]));
    expect(deckSubtreeIds(DECKS, "spanish")).toEqual(new Set(["spanish"]));
  });
});

describe("deckPath", () => {
  it("joins the titles from the root down", () => {
    expect(deckPath(DECKS, "spanish")).toBe("LANGUAGES › ROMANCE › SPANISH");
    expect(deckPath(DECKS, "music")).toBe("MUSIC");
  });
});

describe("deckDropParent", () => {
  it("moves a deck under the deck it is dropped on", () => {
    expect(deckDropParent(DECKS, "spanish", "music")).toBe("music");
    expect(deckDropParent(DECKS, "music", "spanish")).toBe("spanish");
  });

  it("moves a deck to the top level when it is dropped there", () => {
    expect(deckDropParent(DECKS, "romance", null)).toBeNull();
  });

  it("refuses a drop on the deck itself or on a deck below it", () => {
    expect(deckDropParent(DECKS, "romance", "romance")).toBeUndefined();
    expect(deckDropParent(DECKS, "languages", "spanish")).toBeUndefined();
  });

  it("ignores a drop that changes nothing", () => {
    expect(deckDropParent(DECKS, "spanish", "romance")).toBeUndefined();
    expect(deckDropParent(DECKS, "music", null)).toBeUndefined();
  });

  it("ignores a drop that names a deck no longer listed", () => {
    expect(deckDropParent(DECKS, "spanish", "gone")).toBeUndefined();
    expect(deckDropParent(DECKS, "gone", "music")).toBeUndefined();
  });
});

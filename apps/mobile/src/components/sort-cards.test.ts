import type { Card, Template } from "@koloda/srs";
import { card, template, TEMPLATE_ID } from "../test/cards";
import { sortCards } from "./sort-cards";
import type { CardSort } from "./sort-cards";

// WHY: the fixtures hold wire strings; the list sorts the revived cards, whose times are dates.
function revived(raw: ReturnType<typeof card>): Card {
  const time = (value: unknown) => (typeof value === "string" ? new Date(value) : value);
  return {
    ...raw,
    dueAt: time(raw.dueAt),
    createdAt: time(raw.createdAt),
    updatedAt: time(raw.updatedAt),
  } as unknown as Card;
}

const TEMPLATES = new Map([[TEMPLATE_ID, template() as unknown as Template]]);
// In their given order, oldest first.
const CARDS = [
  revived(card("a", "banana", "1", { state: 2, dueAt: "2026-03-02T00:00:00.000Z" })),
  revived(card("b", "Apple", "2", { state: 0, updatedAt: "2026-01-09T00:00:00.000Z" })),
  revived(card("c", "**cherry**", "3", { state: 1, dueAt: "2026-03-01T00:00:00.000Z" })),
  revived(card("d", "apple", "4", { state: 2, dueAt: "2026-03-03T00:00:00.000Z" })),
];

function ids(sort: CardSort | null) {
  return sortCards(CARDS, sort, TEMPLATES).map(({ id }) => id);
}

describe("sortCards", () => {
  it("keeps the given order with no sort", () => {
    expect(ids(null)).toEqual(["a", "b", "c", "d"]);
  });

  it.each([
    {
      case: "a markdown field by its shown text, ignoring case",
      sort: { by: "field", index: 0 },
      ascending: ["b", "d", "a", "c"],
      descending: ["c", "a", "b", "d"],
    },
    { case: "the state", sort: { by: "state" }, ascending: ["b", "c", "a", "d"], descending: ["a", "d", "c", "b"] },
    {
      case: "the due time, an untouched card first",
      sort: { by: "dueAt" },
      ascending: ["b", "c", "a", "d"],
      descending: ["d", "a", "c", "b"],
    },
    {
      case: "the update time, a never-edited card counting as earliest",
      sort: { by: "updatedAt" },
      ascending: ["a", "c", "d", "b"],
      descending: ["b", "a", "c", "d"],
    },
  ] as const)("sorts by $case, either way", ({ sort, ascending, descending }) => {
    expect(ids({ ...sort, isDescending: false })).toEqual(ascending);
    expect(ids({ ...sort, isDescending: true })).toEqual(descending);
  });

  it("sorts by the creation time", () => {
    const later = revived(card("e", "x", "y", { createdAt: "2025-12-31T00:00:00.000Z" }));
    const sorted = sortCards([...CARDS, later], { by: "createdAt", isDescending: false }, TEMPLATES);
    expect(sorted.map(({ id }) => id)).toEqual(["e", "a", "b", "c", "d"]);
  });
});

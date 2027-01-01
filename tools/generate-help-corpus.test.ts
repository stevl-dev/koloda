import { describe, expect, it } from "vitest";
import { buildHelpCorpus, parseTopic } from "./generate-help-corpus.ts";

const decks = parseTopic(
  "docs/specs/DECKS.md",
  [
    "# Decks",
    "",
    "## Scope",
    "",
    "Covers decks.",
    "",
    "## Editing",
    "",
    "Edit a deck.",
    "",
    "## Desktop and Web",
    "",
    "The sidebar lists decks.",
    "",
    "### Collapsing",
    "",
    "Collapse a deck.",
    "",
    "## Mobile App",
    "",
    "The phone edits decks too.",
    "",
    "### Reordering",
    "",
    "Drag a deck.",
    "",
    "## Deleting",
    "",
    "Delete a deck.",
    "",
  ].join("\n"),
);

const appMap = parseTopic("docs/help/APP-MAP.md", "# App Map\n\nWhere each screen is.\n\n## Decks\n\nOn the left.\n");
const phoneAppMap = parseTopic(
  "docs/help/mobile/APP-MAP.md",
  "# App Map\n\nWhere each screen is on the phone.\n\n## Decks\n\nThe Decks tab.\n",
);

const headings = (topics: ReturnType<typeof buildHelpCorpus>, id: string) =>
  topics.find((topic) => topic.id === id)?.sections.map((section) => section.heading);

describe("buildHelpCorpus", () => {
  it("leaves each Mobile App section and its subsections out of the desktop help, and keeps the next section", () => {
    expect(headings(buildHelpCorpus([decks], "desktop"), "decks")).toEqual([
      "Scope",
      "Editing",
      "Desktop and Web",
      "Collapsing",
      "Deleting",
    ]);
  });

  it("leaves each Desktop and Web section and its subsections out of the mobile help, and keeps the next section", () => {
    expect(headings(buildHelpCorpus([decks], "mobile"), "decks")).toEqual([
      "Scope",
      "Editing",
      "Mobile App",
      "Reordering",
      "Deleting",
    ]);
  });

  it("serves a phone variant in place of the shared topic only on mobile", () => {
    const sources = [appMap, phoneAppMap, decks];

    const desktop = buildHelpCorpus(sources, "desktop");
    const mobile = buildHelpCorpus(sources, "mobile");

    expect(desktop.filter((topic) => topic.id === "app-map").map((topic) => topic.path)).toEqual([
      "docs/help/APP-MAP.md",
    ]);
    expect(mobile.filter((topic) => topic.id === "app-map").map((topic) => topic.path)).toEqual([
      "docs/help/mobile/APP-MAP.md",
    ]);
  });

  it("rejects two shared sources with one id", () => {
    const twin = parseTopic("docs/help/DECKS.md", "# Decks\n\nAgain.\n\n## Editing\n\nEdit.\n");

    expect(() => buildHelpCorpus([decks, twin], "mobile")).toThrow(/share the topic id "decks"/);
  });

  it("rejects desktop text that points at a section the desktop help leaves out", () => {
    const pointer = parseTopic(
      "docs/specs/CARDS.md",
      "# Cards\n\n## Scope\n\nCovers cards; the phone orders decks as §Reordering in Decks says.\n",
    );

    expect(() => buildHelpCorpus([decks, pointer], "desktop")).toThrow(
      "docs/specs/CARDS.md: points at §Reordering, which the desktop help leaves out",
    );
    expect(buildHelpCorpus([decks, pointer], "mobile")).toHaveLength(2);
  });

  it("rejects mobile text that points at a section the mobile help leaves out", () => {
    const pointer = parseTopic("docs/help/APP-MAP.md", "# App Map\n\nDecks fold as §Collapsing in Decks says.\n");
    const phoneTopic = { ...pointer, path: "docs/help/mobile/APP-MAP.md" };

    for (const topic of [pointer, phoneTopic]) {
      expect(() => buildHelpCorpus([decks, topic], "mobile")).toThrow(
        `${topic.path}: points at §Collapsing, which the mobile help leaves out`,
      );
    }
    expect(buildHelpCorpus([decks, pointer], "desktop")).toHaveLength(2);
    // The phone never reads a shared topic that its own one replaces, so that topic may point there.
    expect(buildHelpCorpus([decks, pointer, phoneAppMap], "mobile")).toHaveLength(2);
  });
});

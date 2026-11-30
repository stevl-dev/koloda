import { MOBILE_HELP_CORPUS } from "@koloda/ai/help/mobile";
import { appLinkHref } from "./app-links";

const ID = "0b9e3c1a-6f2d-4e8b-9a71-3c5d2e8f1a40";

const SCREENS = [
  "dashboard",
  "decks",
  "algorithms",
  "templates",
  "assistant",
  "settings/interface",
  "settings/learning",
  "settings/hotkeys",
  "settings/ai",
  "settings/sync",
];

// WHY: the phone's help is what the model links from; a target it names must open, and a screen the phone opens
// must be named, or the model never links to it.
describe("the phone's app map", () => {
  const appMap = MOBILE_HELP_CORPUS.find((topic) => topic.id === "app-map");
  const markdown = (appMap?.intro ?? "") + (appMap?.sections.map((section) => section.markdown).join("") ?? "");
  const targets = [...markdown.matchAll(/`koloda:([^`]+)`/g)].map((match) => match[1].replace("<id>", ID));

  it("names only targets the phone opens", () => {
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.filter((target) => appLinkHref(target) === null)).toEqual([]);
  });

  it("names every screen the phone opens", () => {
    const opened = SCREENS.filter((screen) => appLinkHref(screen) !== null);
    expect(opened.filter((screen) => !targets.includes(screen))).toEqual([]);
  });
});

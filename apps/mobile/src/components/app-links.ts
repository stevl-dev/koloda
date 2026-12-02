import { parseAppLinkTarget } from "@koloda/ai";
import type { AppLinkScreen } from "@koloda/ai";
import type { Href } from "expo-router";

// INVARIANT: a screen the phone does not have maps to null, so a link to it shows as its text
// (docs/specs/ASSISTANT-CONVERSATIONS.md §Mobile App).
const SCREEN_HREFS = {
  dashboard: "/",
  statistics: null,
  decks: "/decks",
  algorithms: "/more/presets",
  templates: "/more/templates",
  assistant: "/assistant",
  "settings/interface": "/settings/interface",
  "settings/learning": "/settings/learning",
  "settings/hotkeys": null,
  "settings/ai": "/settings/ai",
  "settings/sync": "/settings/sync",
} as const satisfies Record<AppLinkScreen, Href | null>;

export function appLinkHref(target: string): Href | null {
  const parsed = parseAppLinkTarget(target);
  if (!parsed) return null;
  switch (parsed.kind) {
    case "screen":
      return SCREEN_HREFS[parsed.screen];
    case "deck":
      return { pathname: "/deck/[id]", params: { id: parsed.id } };
    case "template":
      return { pathname: "/template/[id]", params: { id: parsed.id } };
    case "algorithm":
      return { pathname: "/preset/[id]", params: { id: parsed.id } };
  }
}

import { SEED_TEMPLATE_TYPE_BACK_FIELD_ID, SEED_TEMPLATE_TYPE_FRONT_FIELD_ID } from "@koloda/app";
import { describe, expect, it } from "vitest";
import { createCard, createTemplate } from "../../test/test-helpers";
import {
  cardFieldText,
  cardLayoutChoices,
  cardMatchesDueFilter,
  cardMatchesTagFilter,
  cardTagChoices,
} from "./card-rules";

describe("cardFieldText", () => {
  const template = createTemplate();
  template.content.fields[0].type = "markdown";
  template.content.fields[1].type = "text";
  const card = createCard({
    content: {
      [SEED_TEMPLATE_TYPE_FRONT_FIELD_ID]: { text: "# Capital\n\n**Paris**" },
      [SEED_TEMPLATE_TYPE_BACK_FIELD_ID]: { text: "**not** markdown" },
    },
  });

  it.each([
    { case: "a markdown field, without its formatting", index: 0, text: "Capital Paris" },
    { case: "a text field, as written", index: 1, text: "**not** markdown" },
    { case: "a position past the template's fields, as empty", index: 2, text: "" },
  ])("reads $case", ({ index, text }) => {
    expect(cardFieldText(card, template, index)).toBe(text);
  });

  it("reads nothing while the card's template is unknown", () => {
    expect(cardFieldText(card, undefined, 0)).toBe("");
  });
});

describe("cardMatchesDueFilter", () => {
  const now = new Date("2026-03-01T12:00:00.000Z");
  const past = new Date(now.getTime() - 60_000);
  const future = new Date(now.getTime() + 60_000);
  const choices = (isOverdue: boolean, isNotDue: boolean) => ({ isOverdue, isNotDue });

  it.each([
    { case: "a card due a minute ago", dueAt: past, overdue: true, notDue: false },
    { case: "a card due exactly now", dueAt: now, overdue: true, notDue: false },
    { case: "a card due in a minute", dueAt: future, overdue: false, notDue: true },
    { case: "an untouched card, with no due time", dueAt: null, overdue: false, notDue: true },
  ])("sorts $case into one choice", ({ dueAt, overdue, notDue }) => {
    expect(cardMatchesDueFilter(dueAt, choices(true, false), now)).toBe(overdue);
    expect(cardMatchesDueFilter(dueAt, choices(false, true), now)).toBe(notDue);
  });

  it.each([
    { case: "neither choice", isOverdue: false, isNotDue: false },
    { case: "both choices", isOverdue: true, isNotDue: true },
  ])("lets every card through with $case", ({ isOverdue, isNotDue }) => {
    for (const dueAt of [past, now, future, null]) {
      expect(cardMatchesDueFilter(dueAt, choices(isOverdue, isNotDue), now)).toBe(true);
    }
  });
});

describe("cardLayoutChoices", () => {
  const BACKWARD = "01a08376-dc00-7000-8000-00000000b001";
  const oneLayout = createTemplate({ id: "01a08376-dc00-7000-8000-00000000b002", title: "Plain" });
  const twoLayouts = createTemplate({ title: "Words" });
  twoLayouts.content.layouts.push({ ...twoLayouts.content.layouts[0]!, id: BACKWARD, title: "Backward" });

  it("offers none while every template has one layout", () => {
    expect(cardLayoutChoices([createTemplate(), oneLayout])).toEqual([]);
  });

  it("offers each layout by its title for one template", () => {
    expect(cardLayoutChoices([twoLayouts]).map(({ label }) => label)).toEqual([
      twoLayouts.content.layouts[0]!.title,
      "Backward",
    ]);
  });

  it("names the template too once cards use several", () => {
    expect(cardLayoutChoices([twoLayouts, oneLayout]).map(({ label }) => label)).toEqual([
      `Words · ${twoLayouts.content.layouts[0]!.title}`,
      "Words · Backward",
      `Plain · ${oneLayout.content.layouts[0]!.title}`,
    ]);
  });
});

describe("cardTagChoices", () => {
  it("lists the tags as a tree, parents first and siblings by name, adding a parent no card carries", () => {
    const cards = [{ tags: ["Japanese::kanji", "verbs"] }, { tags: ["japanese::grammar::particles", "japanese-n5"] }];

    expect(cardTagChoices(cards)).toEqual([
      { tag: "Japanese", label: "Japanese", depth: 0 },
      { tag: "japanese::grammar", label: "grammar", depth: 1 },
      { tag: "japanese::grammar::particles", label: "particles", depth: 2 },
      { tag: "Japanese::kanji", label: "kanji", depth: 1 },
      { tag: "japanese-n5", label: "japanese-n5", depth: 0 },
      { tag: "verbs", label: "verbs", depth: 0 },
    ]);
  });

  it("lists a tag once, ignoring case, in its first spelling", () => {
    expect(cardTagChoices([{ tags: ["Verbs"] }, { tags: ["verbs"] }])).toEqual([
      { tag: "Verbs", label: "Verbs", depth: 0 },
    ]);
  });
});

describe("cardMatchesTagFilter", () => {
  it.each([
    { tags: ["japanese::grammar"], chosen: ["Japanese"], isMatch: true },
    { tags: ["japanese"], chosen: ["japanese::grammar"], isMatch: false },
    { tags: ["japanese-n5"], chosen: ["japanese"], isMatch: false },
    { tags: ["verbs"], chosen: ["nouns", "verbs"], isMatch: true },
    { tags: [], chosen: ["verbs"], isMatch: false },
    { tags: [], chosen: [], isMatch: true },
  ])("$tags against $chosen: $isMatch", ({ tags, chosen, isMatch }) => {
    expect(cardMatchesTagFilter(tags, chosen)).toBe(isMatch);
  });
});

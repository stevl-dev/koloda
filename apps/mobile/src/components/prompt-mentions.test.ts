import type { Mention } from "@koloda/ai";
import {
  applyPromptEdit,
  findMentionQuery,
  matchMentions,
  pickPromptMention,
  toPromptDisplay,
} from "./prompt-mentions";

const SPANISH: Mention = { kind: "deck", id: "d1", title: "Spanish" };
const MARKUP = "Use @[Spanish](deck:d1) daily";

function caret(at: number) {
  return { start: at, end: at };
}

describe("toPromptDisplay", () => {
  it("shows each mention as @ and its title", () => {
    expect(toPromptDisplay(MARKUP).text).toBe("Use @Spanish daily");
  });
});

describe("applyPromptEdit", () => {
  it("keeps the markup around text typed or deleted outside a mention", () => {
    expect(applyPromptEdit(MARKUP, "Use @Spanish daily!", caret(18))).toEqual({ markup: `${MARKUP}!`, caret: 19 });
    expect(applyPromptEdit(MARKUP, "Us @Spanish daily", caret(3))).toEqual({
      markup: "Us @[Spanish](deck:d1) daily",
      caret: 2,
    });
  });

  it("removes a mention whole when a deletion or a character typed inside it reaches into it", () => {
    expect(applyPromptEdit(MARKUP, "Use @Spanis daily", caret(12))).toEqual({ markup: "Use  daily", caret: 4 });
    expect(applyPromptEdit(MARKUP, "Use @Spaxnish daily", caret(8))).toEqual({ markup: "Use x daily", caret: 5 });
    expect(applyPromptEdit(MARKUP, "Use ily", { start: 6, end: 15 })).toEqual({ markup: "Use ily", caret: 4 });
    expect(applyPromptEdit(MARKUP, "Use @ daily", { start: 4, end: 12 })).toEqual({ markup: "Use @ daily", caret: 5 });
  });

  it("places a deletion by the caret, so the mention's last letter goes when a like letter follows it", () => {
    const markup = "@[Deck](deck:d1)k";

    expect(applyPromptEdit(markup, "@Deck", caret(5)).markup).toBe("k");
    expect(applyPromptEdit(markup, "@Deck", caret(6)).markup).toBe("@[Deck](deck:d1)");
  });

  it("types at either edge of a mention without removing it", () => {
    expect(applyPromptEdit(MARKUP, "Use x@Spanish daily", caret(4)).markup).toBe("Use x@[Spanish](deck:d1) daily");
    expect(applyPromptEdit(MARKUP, "Use @Spanishx daily", caret(12)).markup).toBe("Use @[Spanish](deck:d1)x daily");
  });
});

describe("findMentionQuery", () => {
  it("finds the @ the caret types after, at the start or after whitespace, with the text since", () => {
    expect(findMentionQuery(toPromptDisplay("@sp"), caret(3))).toEqual({ start: 0, query: "sp" });
    expect(findMentionQuery(toPromptDisplay("Use @my de"), caret(10))).toEqual({ start: 4, query: "my de" });
    expect(findMentionQuery(toPromptDisplay("Use @"), caret(5))).toEqual({ start: 4, query: "" });
  });

  it("finds none inside a word, across a line, in a selection, or inside a mention", () => {
    expect(findMentionQuery(toPromptDisplay("me@sp"), caret(5))).toBeNull();
    expect(findMentionQuery(toPromptDisplay("@sp\nx"), caret(5))).toBeNull();
    expect(findMentionQuery(toPromptDisplay("@sp"), { start: 1, end: 3 })).toBeNull();
    expect(findMentionQuery(toPromptDisplay(MARKUP), caret(8))).toBeNull();
  });
});

describe("pickPromptMention", () => {
  it("replaces the @ and its filter with the mention and a space, the caret after them", () => {
    expect(pickPromptMention("Use @sp daily", { start: 4, query: "sp" }, 7, SPANISH)).toEqual({
      markup: "Use @[Spanish](deck:d1)  daily",
      caret: 13,
    });
  });
});

describe("matchMentions", () => {
  it("keeps titles that contain the text, ignoring case, sorted by title", () => {
    const mentions: Mention[] = [
      { kind: "template", id: "t1", title: "Spanish words" },
      { kind: "algorithm", id: "a1", title: "Fast" },
      SPANISH,
    ];

    expect(matchMentions(mentions, "SPAN", "en").map(({ title }) => title)).toEqual(["Spanish", "Spanish words"]);
    expect(matchMentions(mentions, "", "en").map(({ title }) => title)).toEqual(["Fast", "Spanish", "Spanish words"]);
  });
});

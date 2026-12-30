import { describe, expect, it } from "vitest";
import { getClozeMarkdown, getClozeNumbers, getClozeSegments } from "./cloze";
import { readRuleCases } from "../test/rule-cases";

describe("getClozeNumbers", () => {
  it.each(readRuleCases("cloze.json", "cloze-numbers"))("$name", ({ input, expect: outcome }) => {
    expect({ accepted: true, stored: getClozeNumbers(input as string) }).toEqual(outcome);
  });
});

describe("getClozeSegments", () => {
  const front = (text: string, number: number) =>
    getClozeSegments(text, number, "front")
      .map((segment) => segment.text)
      .join("");

  it("hides the card's deletions and shows the others", () => {
    const text = "{{c1::Paris::city}} is the capital of {{c2::France}}";
    expect(front(text, 1)).toBe("[city] is the capital of France");
    expect(front(text, 2)).toBe("Paris is the capital of [...]");
  });

  it("reveals the card's deletions on the back, marked", () => {
    expect(getClozeSegments("a {{c1::b::hint}} c", 1, "back")).toEqual([
      { text: "a ", isDeletion: false },
      { text: "b", isDeletion: true },
      { text: " c", isDeletion: false },
    ]);
  });

  it("hides an outer deletion with what is inside it, and only the inner one for its number", () => {
    const text = "{{c1::Canberra was {{c2::founded}}}} in 1913";
    expect(front(text, 1)).toBe("[...] in 1913");
    expect(front(text, 2)).toBe("Canberra was [...] in 1913");
  });

  it("hides nothing for a number the text lost", () => {
    expect(front("{{c1::Paris}}", 2)).toBe("Paris");
  });
});

describe("getClozeMarkdown", () => {
  it("marks each line of a deletion after its list marker", () => {
    expect(getClozeMarkdown("{{c1::- one\n- two}}", 1, "back")).toBe("- \u2E28one\u2E29\n- \u2E28two\u2E29");
    expect(getClozeMarkdown("a {{c1::- b}}", 1, "back")).toBe("a \u2E28- b\u2E29");
  });
});

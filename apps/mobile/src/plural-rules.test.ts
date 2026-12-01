import { PluralRulesShim } from "./plural-rules";

const VALUES = [...Array.from({ length: 251 }, (_, i) => i), 1001, 1011, 1022, 1112, -1, -2, -5, 0.5, 1.5, 2.5, 21.5];

describe("PluralRulesShim", () => {
  // WHY: Node has the ICU rules Hermes lacks, so they are the reference the shim must match.
  it.each([
    ["en", "cardinal"],
    ["en", "ordinal"],
    ["ru", "cardinal"],
    ["ru", "ordinal"],
  ] as const)("matches Intl.PluralRules for %s %s", (locale, type) => {
    const shim = new PluralRulesShim([locale], { type });
    const reference = new Intl.PluralRules([locale], { type });

    expect(VALUES.map((value) => shim.select(value))).toEqual(VALUES.map((value) => reference.select(value)));
  });

  it("reads the language from a regional locale and falls back to English for others", () => {
    expect(new PluralRulesShim("ru-RU").select(3)).toBe("few");
    expect(new PluralRulesShim(["de"]).select(3)).toBe("other");
    expect(new PluralRulesShim(["de"], { type: "ordinal" }).select(3)).toBe("few");
  });
});

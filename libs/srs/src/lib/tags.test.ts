import { describe, expect, it } from "vitest";
import { isTagMatch, normalizeTags } from "./tags";
import { readRuleCases } from "../test/rule-cases";

describe("normalizeTags", () => {
  it.each(readRuleCases("tags.json", "tags"))("$name", ({ input, expect: outcome }) => {
    expect({ accepted: true, stored: normalizeTags(input as string[]) }).toEqual(outcome);
  });
});

describe("isTagMatch", () => {
  it.each(readRuleCases("tags.json", "tag-match"))("$name", ({ input, expect: outcome }) => {
    const { tag, filter } = input as { tag: string; filter: string };
    expect({ allowed: isTagMatch(tag, filter) }).toEqual(outcome);
  });
});

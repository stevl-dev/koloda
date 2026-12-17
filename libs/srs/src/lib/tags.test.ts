import { describe, expect, it } from "vitest";
import { changeTags, isTagMatch, libraryTags, normalizeTags, respellTags } from "./tags";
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

describe("changeTags", () => {
  it.each(readRuleCases("tags.json", "tag-changes"))("$name", ({ input, expect: outcome }) => {
    const { tags, add, remove } = input as { tags: string[]; add: string[]; remove: string[] };
    expect({ accepted: true, stored: changeTags(tags, add, remove) }).toEqual(outcome);
  });
});

describe("respellTags", () => {
  it.each(readRuleCases("tags.json", "tag-spellings"))("$name", ({ input, expect: outcome }) => {
    const { tags, own, library } = input as { tags: string[]; own: string[]; library: string[] };
    const spellings = new Map<string, string>();
    respellTags(library, [], spellings);
    expect({ accepted: true, stored: respellTags(tags, own, spellings) }).toEqual(outcome);
  });
});

describe("libraryTags", () => {
  it.each(readRuleCases("tags.json", "library-tags"))("$name", ({ input, expect: outcome }) => {
    expect({ accepted: true, stored: libraryTags(input as string[]) }).toEqual(outcome);
  });
});

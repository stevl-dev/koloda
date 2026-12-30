import { describe, expect, it } from "vitest";
import { getEntryCards, getEntryContentSchema, getEntryContentValidation, getInsertEntrySchema } from "./entries";
import type { EntryContent } from "./entries";
import type { Template, TemplateFields } from "./templates";
import { observeRuleOutcome, readRuleCases } from "../test/rule-cases";

const ID = "01900000-0000-7000-8000-000000000001";

/** A template with the case's fields and one layout that shows its first field. */
function oneLayout(fields: TemplateFields): Pick<Template, "content"> {
  return {
    content: {
      fields,
      layouts: [
        {
          id: "01900000-0000-7000-8000-0000000000a1",
          title: "Card 1",
          items: [{ field: fields[0]!.id, operation: "display" }],
        },
      ],
    },
  };
}

// WHY: ENTRIES.md (§Content) requires every template field to be present; a missing key reports field-empty
// because the UI catalog translates only that code.
describe("getEntryContentSchema", () => {
  const contentCases = readRuleCases("entries.json", "content");

  it.each(contentCases)("$name", (ruleCase) => {
    const { template, content } = ruleCase.input as { template: TemplateFields; content: unknown };
    const result = getEntryContentSchema(oneLayout(template)).safeParse(content);
    expect(observeRuleOutcome(ruleCase, result, () => undefined)).toEqual(ruleCase.expect);
  });

  it("reports a missing key at that field's path", () => {
    const ruleCase = contentCases.find((candidate) => candidate.name === "required field key missing");
    const { template, content } = ruleCase!.input as { template: TemplateFields; content: unknown };
    const result = getEntryContentValidation(template).content.safeParse(content);
    expect(result.error?.issues[0]?.path).toEqual([template[0]?.id]);
  });
});

// WHY: not shared cases, since 201 different ids cannot be written with `repeat`; the Rust twin is
// `test_linked_file_limit` in `crates/koloda/tests/domain/entries_content_tests.rs`.
describe("linked file limit", () => {
  const template = oneLayout([{ id: ID, title: "Front", type: "text", isRequired: true }]);
  const link = (index: number) => `![](attachment:${index.toString(16).padStart(64, "0")})`;
  const parse = (links: string[]) => getEntryContentSchema(template).safeParse({ [ID]: { text: links.join(" ") } });
  const links = Array.from({ length: 200 }, (_, index) => link(index));

  it("takes 200 different files, however often each is linked", () => {
    expect(parse([...links, ...links]).success).toBe(true);
  });

  it("refuses one more", () => {
    const issues = parse([...links, link(200)]).error?.issues;
    expect(issues?.map((issue) => issue.message)).toEqual(["validation.entries.content.too-many-files"]);
  });
});

describe("getEntryCards", () => {
  it.each(readRuleCases("entries.json", "card-layouts"))("$name", (ruleCase) => {
    const { template, content } = ruleCase.input as { template: Template["content"]; content: EntryContent };
    const result = getEntryContentSchema({ content: template }).safeParse(content);
    const outcome = observeRuleOutcome(ruleCase, result, () =>
      // A card of a cloze layout reads "<layout id> <number>".
      getEntryCards(template.layouts, content).map(({ layout, clozeNumber }) =>
        clozeNumber === 0 ? layout.id : `${layout.id} ${clozeNumber}`,
      ),
    );
    expect(outcome).toEqual(ruleCase.expect);
  });
});

describe("getInsertEntrySchema", () => {
  it("keeps only the template's fields and leaves the source id out when none is given", () => {
    const template = oneLayout([{ id: ID, title: "Front", type: "text", isRequired: true }]);
    const parsed = getInsertEntrySchema(template).parse({
      deckId: ID,
      templateId: ID,
      content: { [ID]: { text: "hola" }, other: { text: "dropped" } },
    });
    expect(parsed.content).toEqual({ [ID]: { text: "hola" } });
    expect(parsed.sourceId).toBeUndefined();
  });
});

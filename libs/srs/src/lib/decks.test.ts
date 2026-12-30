import { describe, expect, it } from "vitest";
import { deckValidation, updateDeckSchema } from "./decks";
import { observeRuleOutcome, readRuleCases } from "../test/rule-cases";

const ID = "01900000-0000-7000-8000-000000000001";

// WHY: Zod 4 `z.uuid()` accepts the nil and max literals, though neither has a version nibble.
describe("deckValidation references", () => {
  it.each(readRuleCases("decks.json", "references"))("$name", (ruleCase) => {
    const payload = { id: ID, title: "German", algorithmId: ID, templateId: ID, ...(ruleCase.input as object) };
    const result = deckValidation.safeParse(payload);
    expect(observeRuleOutcome(ruleCase, result, () => undefined)).toEqual(ruleCase.expect);
    // WHY: a form shows every issue, so a row that breaks one reference must not flag the other one too.
    expect(result.error?.issues ?? []).toHaveLength("code" in ruleCase.expect ? 1 : 0);
  });
});

// Twin of the description test in `crates/koloda/tests/domain/decks_validation_tests.rs`.
describe("deck description", () => {
  const values = { title: "German", algorithmId: ID, templateId: ID };

  it.each([
    ["at the limit", "a".repeat(16_384), true],
    ["at the limit after trimming", `  ${"a".repeat(16_384)}\n`, true],
    ["one past the limit", "a".repeat(16_385), false],
    ["counted in UTF-16 units", "😀".repeat(8_193), false],
  ])("%s", (_, description, isAccepted) => {
    const result = updateDeckSchema.safeParse({ ...values, description });
    expect(result.error?.issues[0]?.message).toBe(isAccepted ? undefined : "validation.decks.description.too-long");
  });
});

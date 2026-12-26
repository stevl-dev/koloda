import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEARNING_SETTINGS,
  learningSettingsValidation,
  parseDayStartsAt,
  resolvedLearningSettingsValidation,
} from "./settings-learning";
import { observeRuleOutcome, readRuleCases } from "../test/rule-cases";

const defaults = {
  algorithm: "01900000-0000-7000-8000-000000000001",
  template: "01900000-0000-7000-8000-000000000002",
};

describe("parseDayStartsAt", () => {
  it.each([
    { name: "00:00", input: "00:00", hours: 0, minutes: 0 },
    { name: "05:00", input: "05:00", hours: 5, minutes: 0 },
    { name: "23:59", input: "23:59", hours: 23, minutes: 59 },
  ])("returns hours and minutes for $name", ({ input, hours, minutes }) => {
    expect(parseDayStartsAt(input)).toEqual({ hours, minutes });
  });
});

const RULES_BASE = {
  defaults,
  dailyLimits: {
    total: 100,
    untouched: { value: 20, counts: true },
    learn: { value: 30, counts: true },
    review: { value: 50, counts: true },
  },
  dayStartsAt: "04:00",
  learnAheadLimit: [4, 0],
  typedAnswer: {
    diff: "character",
    matchCase: false,
    matchAccents: true,
    matchPunctuation: true,
    matchInnerWhitespace: true,
  },
};

function keyPaths(value: object): string[] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === "object" && !Array.isArray(child)
      ? [key, ...keyPaths(child).map((path) => `${key}.${path}`)]
      : [key],
  );
}

const RULE_CASES = readRuleCases("settings-learning.json", "rules");

describe("learningSettingsValidation", () => {
  it("pins DEFAULT_LEARNING_SETTINGS to the persisted defaults", () => {
    expect(DEFAULT_LEARNING_SETTINGS).toEqual({
      defaults: {
        algorithm: "01a08376-dc00-7001-8000-000000000100",
        template: "01a08376-dc00-7003-8000-000000000300",
      },
      dailyLimits: {
        total: 200,
        untouched: { value: 50, counts: true },
        learn: { value: null, counts: false },
        review: { value: 200, counts: true },
      },
      dayStartsAt: "05:00",
      learnAheadLimit: [0, 30],
      typedAnswer: {
        diff: "character",
        matchCase: false,
        matchAccents: true,
        matchPunctuation: true,
        matchInnerWhitespace: true,
      },
    });
  });

  it.each(readRuleCases("settings-learning.json", "defaults"))("fills defaults: $name", (ruleCase) => {
    const result = learningSettingsValidation.safeParse(ruleCase.input);
    expect(observeRuleOutcome(ruleCase, result, (data) => data)).toEqual(ruleCase.expect);
  });
});

describe.each([
  { name: "defaulting", schema: learningSettingsValidation },
  { name: "resolved", schema: resolvedLearningSettingsValidation },
])("$name schema rules", ({ schema }) => {
  it.each(RULE_CASES)("$name", (ruleCase) => {
    const result = schema.safeParse({ ...RULES_BASE, ...(ruleCase.input as object) });
    expect(observeRuleOutcome(ruleCase, result, () => undefined)).toEqual(ruleCase.expect);
  });

  // WHY: a form shows every issue, so a row that breaks one rule must report that code alone.
  // "empty defaults object" is left out: it lacks both ids, which is two issues.
  it.each(RULE_CASES.filter(({ name, expect: answer }) => "code" in answer && name !== "empty defaults object"))(
    "$name is the only issue",
    (ruleCase) => {
      const result = schema.safeParse({ ...RULES_BASE, ...(ruleCase.input as object) });
      expect(result.error?.issues).toHaveLength(1);
    },
  );
});

const HOURS_RANGE = "validation.settings-learning.learn-ahead-limit.hours-range";
const MINUTES_RANGE = "validation.settings-learning.learn-ahead-limit.minutes-range";

describe.each([
  { name: "defaulting", schema: learningSettingsValidation },
  { name: "resolved", schema: resolvedLearningSettingsValidation },
])("learn-ahead codes the form reports on the $name schema", ({ schema }) => {
  // WHY: Rust stores the learn-ahead parts as u32, so serde refuses a negative there before any code exists, and the
  // shared rows expect only a rejection. A form shows the issue's code, so the same rows are checked for it here.
  it.each([
    { name: "learn ahead -1h", code: HOURS_RANGE },
    { name: "learn ahead -1m", code: MINUTES_RANGE },
  ])("reports $name with its code", ({ name, code }) => {
    const ruleCase = RULE_CASES.find((candidate) => candidate.name === name);
    const result = schema.safeParse({ ...RULES_BASE, ...(ruleCase?.input as object) });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([code]);
  });

  // WHY: a cleared NumberField commits `NaN`, which JSON cannot carry, so these rows cannot join the shared file.
  it.each([
    { name: "hours", learnAheadLimit: [Number.NaN, 0], code: HOURS_RANGE },
    { name: "minutes", learnAheadLimit: [0, Number.NaN], code: MINUTES_RANGE },
  ])("rejects cleared $name (NaN) with its code", ({ learnAheadLimit, code }) => {
    const result = schema.safeParse({ ...RULES_BASE, learnAheadLimit });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([code]);
  });
});

describe("resolvedLearningSettingsValidation", () => {
  it.each(keyPaths(RULES_BASE))("has no default for %s", (path) => {
    const keys = path.split(".");
    const last = keys.pop()!;
    const content: Record<string, unknown> = structuredClone(RULES_BASE);
    delete keys.reduce((parent, key) => parent[key] as Record<string, unknown>, content)[last];

    const result = resolvedLearningSettingsValidation.safeParse(content);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([path]);
  });
});

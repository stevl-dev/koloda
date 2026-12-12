import { DEFAULT_FSRS_ALGORITHM } from "@koloda/srs";
import type { AlgorithmFSRS } from "@koloda/srs";
import { describe, expect, it } from "vitest";
import { isRescheduleOffered } from "./algorithm-rules";

describe("isRescheduleOffered", () => {
  it.each<[string, Partial<AlgorithmFSRS>, boolean]>([
    ["desired retention", { retention: 85 }, true],
    ["maximum interval", { maximumInterval: 365 }, true],
    ["weights", { weights: DEFAULT_FSRS_ALGORITHM.weights.replace("0.1104", "0.2") }, false],
    ["fuzz", { isFuzzEnabled: false }, false],
    ["learning steps", { learningSteps: [[5, "m"]] }, false],
    ["nothing", {}, false],
  ])("a change to %s offers it: %s", (_, change, expected) => {
    expect(isRescheduleOffered(DEFAULT_FSRS_ALGORITHM, { ...DEFAULT_FSRS_ALGORITHM, ...change })).toBe(expected);
  });
});

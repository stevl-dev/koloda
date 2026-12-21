import { DEFAULT_FSRS_ALGORITHM } from "@koloda/srs";
import type { AlgorithmFSRS } from "@koloda/srs";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isRescheduleOffered, useRescheduleOption } from "./algorithm-rules";

describe("isRescheduleOffered", () => {
  it.each<[string, Partial<AlgorithmFSRS>, boolean]>([
    ["desired retention", { retention: 85 }, true],
    ["maximum interval", { maximumInterval: 365 }, true],
    ["weights", { weights: DEFAULT_FSRS_ALGORITHM.weights.replace("0.1104", "0.2") }, true],
    ["fuzz", { isFuzzEnabled: false }, false],
    ["learning steps", { learningSteps: [[5, "m"]] }, false],
    ["nothing", {}, false],
  ])("a change to %s offers it: %s", (_, change, expected) => {
    expect(isRescheduleOffered(DEFAULT_FSRS_ALGORITHM, { ...DEFAULT_FSRS_ALGORITHM, ...change })).toBe(expected);
  });
});

describe("useRescheduleOption", () => {
  it("keeps the user's choice while offered, and is on again each time the offer returns", () => {
    const { result, rerender } = renderHook(({ isOffered }) => useRescheduleOption(isOffered), {
      initialProps: { isOffered: true },
    });
    expect(result.current[0]).toBe(true);

    act(() => result.current[1](false));
    rerender({ isOffered: true });
    expect(result.current[0]).toBe(false);

    rerender({ isOffered: false });
    rerender({ isOffered: true });
    expect(result.current[0]).toBe(true);
  });
});

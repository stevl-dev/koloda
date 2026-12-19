import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// WHY: the file sits outside this package, so its directory is in the `test` Nx inputs (project.json).
// File shape: `crates/koloda/tests/cases/README.md` (§FSRS scheduler pins).
const FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../crates/koloda/tests/cases/fsrs-scheduler.json",
);

/** Stability, fast stability, and difficulty. */
type Memory = [number, number, number];

type WeightChanges = Record<string, number>;

export type FSRSSchedulerCases = {
  algorithm: { retention: number; isFuzzEnabled: boolean; maximumInterval: number; weights: number[] };
  memory: Array<{ name: string; weightChanges?: WeightChanges; grades: Array<[number, number]>; stored: Memory }>;
  reschedule: Array<{
    name: string;
    memory: Memory;
    algorithmChanges?: { retention?: number; isFuzzEnabled?: boolean; maximumInterval?: number };
    weightChanges?: WeightChanges;
    card: { id: string; reps: number };
    days: number;
    scheduledDays: number;
  }>;
  clipping: Array<{ name: string; weightChanges: WeightChanges; clipped: WeightChanges }>;
};

export function readFSRSSchedulerCases(): FSRSSchedulerCases {
  return JSON.parse(readFileSync(FILE, "utf8")) as FSRSSchedulerCases;
}

/** The file's weights with `changes` written over them, by index. */
export function changedWeights(cases: FSRSSchedulerCases, ...changes: Array<WeightChanges | undefined>): number[] {
  const weights = [...cases.algorithm.weights];
  for (const change of changes) {
    for (const [index, value] of Object.entries(change ?? {})) weights[Number(index)] = value;
  }
  return weights;
}

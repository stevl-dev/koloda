import type { AlgorithmFSRS } from "@koloda/srs";

// INVARIANT: one path per edited algorithm sync group (crates/koloda/tests/cases/editor-sync-groups.json).
export const ALGORITHM_SYNC_GROUPS = ["title", "notes", "content"] as const;

// INVARIANT: desired retention and the maximum interval set a review card's due time from its memory; a change to the
// other parameters offers no reschedule (ALGORITHMS.md §Editing Algorithms).
export function isRescheduleOffered(saved: AlgorithmFSRS, edited: AlgorithmFSRS) {
  return saved.retention !== edited.retention || saved.maximumInterval !== edited.maximumInterval;
}

import type { AlgorithmFSRS } from "@koloda/srs";
import { useState } from "react";

// INVARIANT: one path per edited algorithm sync group (crates/koloda/tests/cases/editor-sync-groups.json).
export const ALGORITHM_SYNC_GROUPS = ["title", "notes", "content"] as const;

// INVARIANT: desired retention, the maximum interval, and the weights set a review card's due time from its memory; a
// change to the other parameters offers no reschedule (ALGORITHMS.md §Editing Algorithms).
// WHY: the weights offer it only because a native save of new weights recomputes memory first; without that, the due
// times would come from memory the old weights fit.
export function isRescheduleOffered(saved: AlgorithmFSRS, edited: AlgorithmFSRS) {
  return (
    saved.retention !== edited.retention ||
    saved.maximumInterval !== edited.maximumInterval ||
    saved.weights !== edited.weights
  );
}

// INVARIANT: the reschedule option is on each time it is offered, and nothing remembers the last choice
// (ALGORITHMS.md §Editing Algorithms, §Optimization).
export function useRescheduleOption(isOffered: boolean) {
  const [isRescheduling, setIsRescheduling] = useState(true);
  const [wasOffered, setWasOffered] = useState(isOffered);
  // WHY: adjusted during render, not in an effect, so a returning offer never shows the option off for a frame.
  if (isOffered !== wasOffered) {
    setWasOffered(isOffered);
    if (isOffered) setIsRescheduling(true);
  }
  return [isRescheduling, setIsRescheduling] as const;
}

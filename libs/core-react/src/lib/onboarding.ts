import { atomWithStorage } from "jotai/utils";

/**
 * Device-local onboarding state (ONBOARDING.md, docs/decisions/STORAGE-BUCKETS.md).
 * INVARIANT: only a first setup from scratch writes it. A device that joined a sync space, or was set up before
 * onboarding existed, has none and is never onboarded; do not default a missing value to "offered".
 */
export type Onboarding = {
  intro: "offered" | "skipped" | "completed";
  // INVARIANT: "showing" starts when the first real lesson reaches its cards, and the close of a lesson that reached
  // its cards makes it "shown" for good. A quit during the lesson leaves it "showing" for the next such lesson.
  gradeHint?: "showing" | "shown";
};

const ONBOARDING_STORAGE_KEY = "koloda-onboarding";

// WHY: read on init, so the first render already knows whether to open the intro instead of seeing null for a frame.
export const onboardingAtom = atomWithStorage<Onboarding | null>(ONBOARDING_STORAGE_KEY, null, undefined, {
  getOnInit: true,
});

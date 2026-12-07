import { atomWithStorage } from "jotai/utils";

/**
 * Device-local onboarding state (ONBOARDING.md, docs/decisions/STORAGE-BUCKETS.md).
 * INVARIANT: only a first setup from scratch writes it. A device that joined a sync space, or was set up before
 * onboarding existed, has none and is never onboarded; do not default a missing value to "offered".
 */
export type Onboarding = {
  intro: "offered" | "skipped" | "completed";
  // INVARIANT: "showing" lasts while the first real lesson is open; its close makes it "shown" for good.
  gradeHint?: "showing" | "shown";
};

const ONBOARDING_STORAGE_KEY = "koloda-onboarding";

// WHY: read on init, so the first render already knows whether to open the intro instead of seeing null for a frame.
export const onboardingAtom = atomWithStorage<Onboarding | null>(ONBOARDING_STORAGE_KEY, null, undefined, {
  getOnInit: true,
});

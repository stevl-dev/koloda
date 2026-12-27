import { atom } from "jotai";
import { isSetupForRequest } from "./lesson-reducer";
import { lessonStateAtom } from "./lesson-store";

export const lessonPhaseAtom = atom((get) => get(lessonStateAtom).phase);

export const lessonIsOpenAtom = atom((get) => get(lessonPhaseAtom) !== "closed");

export const lessonRequestAtom = atom((get) => get(lessonStateAtom).request);

export const lessonSetupAtom = atom((get) => get(lessonStateAtom).setup);

/** Whether the setup's counts are for the chosen tag; a lesson waits for them before it starts. */
export const lessonSetupIsCurrentAtom = atom((get) => {
  const { setup, request } = get(lessonStateAtom);
  return !!setup && !!request && isSetupForRequest(setup, request);
});

export const lessonAmountsAtom = atom((get) => get(lessonSetupAtom)?.amounts);

export const lessonAvailableAtom = atom((get) => get(lessonSetupAtom)?.available);

export const lessonHasSessionAtom = atom((get) => get(lessonStateAtom).session != null);

// WHY: a load that matches no cards makes a session too, but never shows a card (LESSON-SESSION.md §Studying).
export const lessonHasReachedCardsAtom = atom((get) => get(lessonStateAtom).session?.content != null);

export const lessonContentAtom = atom((get) => get(lessonStateAtom).session?.content);

export const lessonSessionCardsAtom = atom((get) => get(lessonStateAtom).session?.data.cards);

export const lessonNextDueAtAtom = atom((get) => {
  const dueAts = Object.values(get(lessonStateAtom).session?.dueAtByCard ?? {});
  return dueAts.length ? Math.min(...dueAts) : null;
});

export const lessonProgressAtom = atom((get) => get(lessonStateAtom).session?.progress);

export const lessonTerminationRequestedAtom = atom((get) => get(lessonStateAtom).isTerminationRequested);

export const lessonLoadErrorAtom = atom((get) => get(lessonStateAtom).loadError);

export const lessonUploadQueueAtom = atom((get) => get(lessonStateAtom).upload.queue);

export const lessonUploadLogAtom = atom((get) => get(lessonStateAtom).upload.log);

import type { Queries } from "@koloda/core-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useEffectEvent } from "react";
import { settleLessonUploadAtom } from "./lesson-actions";
import type { LessonUpload } from "./lesson-reducer";
import { lessonUploadQueueAtom } from "./lesson-selectors";

// INVARIANT: every lesson's saves share this scope, so TanStack Query runs them one at a time and in order.
export const LESSON_RESULTS_SCOPE = { id: "lesson-results" };

// WHY: outside the hook, so a remount never sends a result twice.
const sentUploads = new WeakSet<LessonUpload>();

export function useLessonUploader({ submitLessonResultMutation }: Pick<Queries, "submitLessonResultMutation">) {
  const queryClient = useQueryClient();
  const queue = useAtomValue(lessonUploadQueueAtom);
  const settle = useSetAtom(settleLessonUploadAtom);

  const send = useEffectEvent((upload: LessonUpload) => {
    if (sentUploads.has(upload)) return;
    sentUploads.add(upload);
    // WHY: on the mutation cache, not through `useMutation`, whose `mutate` callbacks are dropped on unmount and by the
    // next `mutate`. The saves go on after the lesson closes (LESSON-SESSION.md §Persisting Results).
    queryClient
      .getMutationCache()
      .build(queryClient, { ...submitLessonResultMutation(), scope: LESSON_RESULTS_SCOPE })
      .execute({ card: upload.card, review: upload.review })
      .then(
        () => settle({ upload, status: "success" }),
        () => settle({ upload, status: "error" }),
      );
  });

  useEffect(() => {
    queue.forEach((upload) => send(upload));
  }, [queue]);
}

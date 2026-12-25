import type { Queries } from "@koloda/core-react";
import { useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useEffectEvent } from "react";
import { settleLessonUploadAtom } from "./lesson-actions";
import type { LessonResultUploadStatus, LessonUpload } from "./lesson-reducer";
import { lessonUploadQueueAtom } from "./lesson-selectors";

// INVARIANT: a result is saved only after the one held here, whose place it takes, so saves run one at a time and in
// order. No entry means that nothing is being saved, which `refreshAfterLesson` relies on.
// WHY: not a mutation `scope`. TanStack Query starts a mutation that waited in one only while the window is visible, so
// closing a hidden window would lose the grades still waiting.
export const lastLessonSave = new WeakMap<QueryClient, Promise<unknown>>();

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
    const save = () =>
      queryClient
        .getMutationCache()
        .build(queryClient, submitLessonResultMutation())
        .execute({ card: upload.card, review: upload.review });
    const saving = (lastLessonSave.get(queryClient) ?? Promise.resolve()).then(save, save);
    lastLessonSave.set(queryClient, saving);
    const finish = (status: LessonResultUploadStatus) => {
      if (lastLessonSave.get(queryClient) === saving) lastLessonSave.delete(queryClient);
      settle({ upload, status });
    };
    saving.then(
      () => finish("success"),
      () => finish("error"),
    );
  });

  useEffect(() => {
    queue.forEach((upload) => send(upload));
  }, [queue]);
}

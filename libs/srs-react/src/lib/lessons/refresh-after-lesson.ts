import { refreshKinds } from "@koloda/core-react";
import type { QueryClient } from "@tanstack/react-query";
import { LESSON_RESULTS_SCOPE } from "./lesson-uploader";

// WHY: grades are written while the lesson is open and refreshed here, once. A refresh per grade would
// refetch the lesson list and the cards table under the open lesson (docs/decisions/CACHE-REFRESH.md).
export function refreshAfterLesson(queryClient: QueryClient) {
  const isSaving = () =>
    queryClient.isMutating({ predicate: ({ options }) => options.scope?.id === LESSON_RESULTS_SCOPE.id }) > 0;
  const refresh = () => refreshKinds(queryClient, ["cards", "reviews"]);

  if (!isSaving()) {
    refresh();
    return;
  }
  // WHY: a closed lesson goes on saving, and a refresh before its last grade would read the rows from before it.
  const unsubscribe = queryClient.getMutationCache().subscribe(() => {
    if (isSaving()) return;
    unsubscribe();
    refresh();
  });
}

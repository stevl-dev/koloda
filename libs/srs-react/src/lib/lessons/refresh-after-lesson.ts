import { refreshKinds } from "@koloda/core-react";
import type { QueryClient } from "@tanstack/react-query";
import { lastLessonSave } from "./lesson-uploader";

// WHY: grades are written while the lesson is open and refreshed here, once. A refresh per grade would
// refetch the lesson list and the cards table under the open lesson (docs/decisions/CACHE-REFRESH.md).
export function refreshAfterLesson(queryClient: QueryClient) {
  const refresh = () => refreshKinds(queryClient, ["cards", "reviews"]);
  const saving = lastLessonSave.get(queryClient);

  // WHY: a closed lesson goes on saving, and a refresh before its last grade would read the rows from before it.
  if (saving) saving.then(refresh, refresh);
  else refresh();
}

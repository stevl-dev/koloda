import { fetchedAttachmentsAtom, queryKeys, refreshKinds } from "@koloda/core-react";
import type { SyncEvent } from "@koloda/native-host";
import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";

type JotaiStore = ReturnType<typeof createStore>;

export function applySyncEvent(queryClient: QueryClient, store: JotaiStore, event: SyncEvent) {
  switch (event.type) {
    case "changed":
      refreshKinds(queryClient, event.kinds);
      return;
    case "attachmentsFetched":
      store.set(fetchedAttachmentsAtom, event.ids);
      // WHY: a fetched row can turn the cards table's image icon for a reference with no row into its kind's icon.
      void queryClient.invalidateQueries({ queryKey: queryKeys.attachments.rowsAll() });
      return;
    case "status":
      queryClient.setQueryData(queryKeys.sync.status(), event.status);
      return;
  }
}

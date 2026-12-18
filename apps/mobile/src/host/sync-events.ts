import { queryKeys, refreshKinds } from "@koloda/core-react";
import type { SyncEvent } from "@koloda/native-host";
import type { QueryClient } from "@tanstack/react-query";

// The native hosts' event wire (`EventWire` in `crates/koloda-host/src/sync.rs`) also hands JS the engine's errors.
export type MobileSyncEvent = SyncEvent | { type: "error"; message: string };

// WHY: not shared with desktop's `applySyncEvent`: a fetched attachment refreshes its file query here, since the
// phone shows card images, audio, and video from files.
export function applySyncEvent(queryClient: QueryClient, event: MobileSyncEvent) {
  switch (event.type) {
    case "changed":
      refreshKinds(queryClient, event.kinds);
      return;
    case "attachmentsFetched":
      // WHY: a fetched row tells a reference with no row whether it is audio or video (`cards/card-attachment.tsx`).
      void queryClient.invalidateQueries({ queryKey: queryKeys.attachments.rowsAll() });
      for (const id of event.ids) void queryClient.invalidateQueries({ queryKey: queryKeys.attachments.file(id) });
      return;
    case "status":
      queryClient.setQueryData(queryKeys.sync.status(), event.status);
      return;
    // WHY: the status already says why sync stopped; the raw error is for whoever reads the device log.
    case "error":
      console.error(`[sync] ${event.message}`);
      return;
  }
}

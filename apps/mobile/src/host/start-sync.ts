import type { SyncStatus } from "@koloda/app";
import { starterContent } from "@koloda/native-host";
import type { I18nContext } from "@lingui/react";
import type { QueryClient } from "@tanstack/react-query";
import { registerSecretVault } from "../../modules/koloda-secrets";
import type { KolodaFacade } from "./facade";
import { call, wireArgs } from "./facade";
import { reportImageDownloads } from "./image-downloads";
import type { PreferencesStorage } from "./preferences";
import type { MobileSyncEvent } from "./sync-events";
import { applySyncEvent } from "./sync-events";

export const SYNC_START_KEY = ["mobile-sync-start"] as const;

// INVARIANT: the start runs once per launch. `static` keeps a blanket `invalidateQueries()` (after Add, Replace, or a
// restore) from running it again, which `Infinity` does not: the skipToken observers would fail that fetch, and this
// one would start a second engine loop.
export function syncStartQuery(start: () => Promise<SyncStatus>, isEnabled: boolean) {
  return { queryKey: SYNC_START_KEY, queryFn: start, enabled: isEnabled, staleTime: "static" as const, retry: false };
}

// INVARIANT: the vault is registered before the engine starts; Rust refuses to start without one.
// INVARIANT: the image policy and the network reach the host before the engine starts, so its first cycle follows them.
export async function startSync(
  facade: KolodaFacade,
  queryClient: QueryClient,
  t: I18nContext["_"],
  preferences: PreferencesStorage,
) {
  registerSecretVault();
  await reportImageDownloads(facade, preferences);
  const json = await call(() => facade.syncStart(wireArgs(starterContent(t))));
  void applySyncEvents(facade, queryClient);
  return JSON.parse(json) as SyncStatus;
}

// WHY: JS asks for the engine's events instead of passing a listener; `src-rust/src/sync.rs` (`EventQueue`) says why.
async function applySyncEvents(facade: KolodaFacade, queryClient: QueryClient) {
  for (;;) {
    for (const event of await facade.syncEvents()) {
      // WHY: one event that throws must not end the loop, or the UI hears of no change until the app restarts.
      try {
        applySyncEvent(queryClient, JSON.parse(event) as MobileSyncEvent);
      } catch (error) {
        console.error(`[sync] event not applied: ${event}`, error);
      }
    }
  }
}

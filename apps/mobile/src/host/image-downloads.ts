import NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import type { KolodaFacade } from "./facade";
import type { PreferencesStorage } from "./preferences";

// The phone's image download policy (`docs/specs/SYNC.md` §Platform Availability): which image fetches the sync engine
// runs, given whether the network is metered.

export const IMAGE_POLICIES = ["always", "unmetered", "whenShown"] as const;
export type ImagePolicy = (typeof IMAGE_POLICIES)[number];

const IMAGE_POLICY_KEY = "koloda:image-policy";

export function readImagePolicy(preferences: PreferencesStorage): ImagePolicy {
  const saved = preferences.getItem(IMAGE_POLICY_KEY);
  return IMAGE_POLICIES.find((policy) => policy === saved) ?? "always";
}

// WHY: a network whose cost the system has not reported counts as metered, so "Not on mobile data" never spends mobile
// data on a guess; the next report says which it is.
export function isMetered(network: NetInfoState): boolean {
  return network.details?.isConnectionExpensive ?? true;
}

// Tells the engine the saved policy and the network; with no network given, it asks the system for the current one.
export async function reportImageDownloads(
  facade: KolodaFacade,
  preferences: PreferencesStorage,
  network?: NetInfoState,
): Promise<void> {
  const current = network ?? (await NetInfo.fetch());
  facade.syncSetImageDownloads(JSON.stringify({ policy: readImagePolicy(preferences), isMetered: isMetered(current) }));
}

export async function saveImagePolicy(
  facade: KolodaFacade,
  preferences: PreferencesStorage,
  policy: ImagePolicy,
): Promise<void> {
  preferences.setItem(IMAGE_POLICY_KEY, policy);
  await reportImageDownloads(facade, preferences);
}

// Reports each network change until the returned call stops it.
export function watchNetwork(facade: KolodaFacade, preferences: PreferencesStorage): () => void {
  return NetInfo.addEventListener((network) => {
    // WHY: a report the engine refuses leaves its last policy in place; the next change reports again.
    reportImageDownloads(facade, preferences, network).catch(() => {});
  });
}

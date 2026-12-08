import NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import type { KolodaFacade } from "./facade";
import type { PreferencesStorage } from "./preferences";

// The phone's download policies (`docs/specs/SYNC.md` §Platform Availability): which fetches the sync engine runs,
// one policy for images and one for audio and video, given whether the network is metered.

export const IMAGE_POLICIES = ["always", "unmetered", "whenShown"] as const;
export type ImagePolicy = (typeof IMAGE_POLICIES)[number];

export type DownloadKind = "images" | "media";

const POLICY_KEYS: Record<DownloadKind, string> = {
  images: "koloda:image-policy",
  media: "koloda:media-policy",
};

// WHY: one video can cost what thousands of images do, so audio and video wait for a free network until the user
// chooses otherwise.
const DEFAULT_POLICIES: Record<DownloadKind, ImagePolicy> = {
  images: "always",
  media: "unmetered",
};

export function readDownloadPolicy(preferences: PreferencesStorage, kind: DownloadKind): ImagePolicy {
  const saved = preferences.getItem(POLICY_KEYS[kind]);
  return IMAGE_POLICIES.find((policy) => policy === saved) ?? DEFAULT_POLICIES[kind];
}

// WHY: a network whose cost the system has not reported counts as metered, so "Not on mobile data" never spends mobile
// data on a guess; the next report says which it is.
function isMetered(network: NetInfoState): boolean {
  return network.details?.isConnectionExpensive ?? true;
}

// Tells the engine the saved policies and the network; with no network given, it asks the system for the current one.
export async function reportImageDownloads(
  facade: KolodaFacade,
  preferences: PreferencesStorage,
  network?: NetInfoState,
): Promise<void> {
  const current = network ?? (await NetInfo.fetch());
  facade.syncSetImageDownloads(
    JSON.stringify({
      policy: readDownloadPolicy(preferences, "images"),
      mediaPolicy: readDownloadPolicy(preferences, "media"),
      isMetered: isMetered(current),
    }),
  );
}

export async function saveDownloadPolicy(
  facade: KolodaFacade,
  preferences: PreferencesStorage,
  kind: DownloadKind,
  policy: ImagePolicy,
): Promise<void> {
  preferences.setItem(POLICY_KEYS[kind], policy);
  await reportImageDownloads(facade, preferences);
}

// Reports each network change until the returned call stops it.
export function watchNetwork(facade: KolodaFacade, preferences: PreferencesStorage): () => void {
  return NetInfo.addEventListener((network) => {
    // WHY: a report the engine refuses leaves its last policy in place; the next change reports again.
    reportImageDownloads(facade, preferences, network).catch(() => {});
  });
}

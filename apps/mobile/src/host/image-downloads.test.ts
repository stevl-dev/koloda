import NetInfo from "@react-native-community/netinfo";
import type { NetInfoChangeHandler, NetInfoState } from "@react-native-community/netinfo";
import { fakeFacade } from "../test/fake-facade";
import { memoryPreferences } from "../test/memory-preferences";
import { readDownloadPolicy, reportImageDownloads, saveDownloadPolicy, watchNetwork } from "./image-downloads";

const WIFI = { type: "wifi", isConnected: true, details: { isConnectionExpensive: false } } as NetInfoState;
const CELLULAR = { type: "cellular", isConnected: true, details: { isConnectionExpensive: true } } as NetInfoState;
const UNKNOWN = { type: "unknown", isConnected: null, details: null } as NetInfoState;

function reports(syncSetImageDownloads: jest.Mock): unknown[] {
  return syncSetImageDownloads.mock.calls.map(([json]: [string]) => JSON.parse(json));
}

describe("readDownloadPolicy", () => {
  it("reads Always for images until a policy is saved, and for a saved value it does not know", () => {
    expect(readDownloadPolicy(memoryPreferences(), "images")).toBe("always");
    expect(readDownloadPolicy(memoryPreferences({ "koloda:image-policy": "never" }), "images")).toBe("always");
    expect(readDownloadPolicy(memoryPreferences({ "koloda:image-policy": "whenShown" }), "images")).toBe("whenShown");
  });

  it("reads Not on mobile data for audio and video until a policy is saved, apart from the image policy", () => {
    expect(readDownloadPolicy(memoryPreferences(), "media")).toBe("unmetered");
    expect(readDownloadPolicy(memoryPreferences({ "koloda:media-policy": "never" }), "media")).toBe("unmetered");
    expect(readDownloadPolicy(memoryPreferences({ "koloda:image-policy": "always" }), "media")).toBe("unmetered");
    expect(readDownloadPolicy(memoryPreferences({ "koloda:media-policy": "always" }), "media")).toBe("always");
  });
});

describe("reportImageDownloads", () => {
  it("reports a network the system has not costed as metered", async () => {
    const syncSetImageDownloads = jest.fn();
    await reportImageDownloads(fakeFacade({ syncSetImageDownloads }), memoryPreferences(), UNKNOWN);

    expect(reports(syncSetImageDownloads)).toEqual([{ policy: "always", mediaPolicy: "unmetered", isMetered: true }]);
  });
});

describe("saveDownloadPolicy", () => {
  it("saves one kind's policy and reports both with the current network", async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce(WIFI).mockResolvedValueOnce(WIFI);
    const syncSetImageDownloads = jest.fn();
    const preferences = memoryPreferences();

    await saveDownloadPolicy(fakeFacade({ syncSetImageDownloads }), preferences, "images", "unmetered");
    await saveDownloadPolicy(fakeFacade({ syncSetImageDownloads }), preferences, "media", "whenShown");

    expect(readDownloadPolicy(preferences, "images")).toBe("unmetered");
    expect(readDownloadPolicy(preferences, "media")).toBe("whenShown");
    expect(reports(syncSetImageDownloads)).toEqual([
      { policy: "unmetered", mediaPolicy: "unmetered", isMetered: false },
      { policy: "unmetered", mediaPolicy: "whenShown", isMetered: false },
    ]);
  });
});

describe("watchNetwork", () => {
  it("reports the saved policy with each network the system moves to, until stopped", () => {
    let onChange!: NetInfoChangeHandler;
    const unsubscribe = jest.fn();
    jest.mocked(NetInfo.addEventListener).mockImplementationOnce((listener) => {
      onChange = listener;
      return unsubscribe;
    });
    const syncSetImageDownloads = jest.fn();
    const preferences = memoryPreferences({ "koloda:image-policy": "unmetered" });

    const stop = watchNetwork(fakeFacade({ syncSetImageDownloads }), preferences);
    onChange(CELLULAR);
    onChange(WIFI);
    stop();

    expect(reports(syncSetImageDownloads)).toEqual([
      { policy: "unmetered", mediaPolicy: "unmetered", isMetered: true },
      { policy: "unmetered", mediaPolicy: "unmetered", isMetered: false },
    ]);
    expect(unsubscribe).toHaveBeenCalled();
  });
});

import NetInfo from "@react-native-community/netinfo";
import type { NetInfoChangeHandler, NetInfoState } from "@react-native-community/netinfo";
import { fakeFacade } from "../test/fake-facade";
import { memoryPreferences } from "../test/memory-preferences";
import { readImagePolicy, reportImageDownloads, saveImagePolicy, watchNetwork } from "./image-downloads";

const WIFI = { type: "wifi", isConnected: true, details: { isConnectionExpensive: false } } as NetInfoState;
const CELLULAR = { type: "cellular", isConnected: true, details: { isConnectionExpensive: true } } as NetInfoState;
const UNKNOWN = { type: "unknown", isConnected: null, details: null } as NetInfoState;

function reports(syncSetImageDownloads: jest.Mock): unknown[] {
  return syncSetImageDownloads.mock.calls.map(([json]: [string]) => JSON.parse(json));
}

describe("readImagePolicy", () => {
  it("reads Always until a policy is saved, and for a saved value it does not know", () => {
    expect(readImagePolicy(memoryPreferences())).toBe("always");
    expect(readImagePolicy(memoryPreferences({ "koloda:image-policy": "never" }))).toBe("always");
    expect(readImagePolicy(memoryPreferences({ "koloda:image-policy": "whenShown" }))).toBe("whenShown");
  });
});

describe("reportImageDownloads", () => {
  it("reports a network the system has not costed as metered", async () => {
    const syncSetImageDownloads = jest.fn();
    await reportImageDownloads(fakeFacade({ syncSetImageDownloads }), memoryPreferences(), UNKNOWN);

    expect(reports(syncSetImageDownloads)).toEqual([{ policy: "always", isMetered: true }]);
  });
});

describe("saveImagePolicy", () => {
  it("saves the policy and reports it with the current network", async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce(WIFI);
    const syncSetImageDownloads = jest.fn();
    const preferences = memoryPreferences();

    await saveImagePolicy(fakeFacade({ syncSetImageDownloads }), preferences, "unmetered");

    expect(readImagePolicy(preferences)).toBe("unmetered");
    expect(reports(syncSetImageDownloads)).toEqual([{ policy: "unmetered", isMetered: false }]);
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
      { policy: "unmetered", isMetered: true },
      { policy: "unmetered", isMetered: false },
    ]);
    expect(unsubscribe).toHaveBeenCalled();
  });
});

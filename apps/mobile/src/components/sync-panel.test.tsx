import { AppError } from "@koloda/app";
import type { SyncState, SyncStatus } from "@koloda/app";
import { langAtom, queryKeys } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider as JotaiProvider } from "jotai";
import { Alert } from "react-native";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { SYNC_START_KEY, syncStartQuery } from "../host/start-sync";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { SyncPanel } from "./sync-panel";

function statusWith(state: SyncState, overrides: Partial<SyncStatus> = {}): SyncStatus {
  return {
    state,
    lastSuccessAt: null,
    pending: 0,
    held: 0,
    heldForSpace: 0,
    heldForApp: 0,
    uploads: 0,
    fetches: 0,
    lagHot: null,
    lagCold: null,
    skewMs: 0,
    hold: null,
    isOverQuota: false,
    pushResumesAt: null,
    ...overrides,
  };
}

async function renderPanel(status: SyncStatus, overrides: FakeFacadeOverrides = {}, startError?: AppError) {
  activateLanguage("en");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(queryKeys.sync.status(), status);
  if (startError) await client.prefetchQuery(syncStartQuery(() => Promise.reject(startError), true));
  else client.setQueryData(SYNC_START_KEY, status);
  const syncStatus = () => Promise.resolve(JSON.stringify(status));
  const queries = createMobileQueries(fakeFacade({ syncStatus, ...overrides }));

  // WHY: a store per test, so the count a join leaves for the choice does not reach the next test.
  const store = createStore();
  store.set(langAtom, "en");
  return render(
    <I18nProvider i18n={i18n}>
      <JotaiProvider store={store}>
        <QueryClientProvider client={client}>
          <MobileQueriesContext.Provider value={queries}>
            <SyncPanel />
          </MobileQueriesContext.Provider>
        </QueryClientProvider>
      </JotaiProvider>
    </I18nProvider>,
  );
}

function answer(alert: jest.SpyInstance, choice: string) {
  const buttons: { text: string; onPress?: () => void }[] = alert.mock.lastCall[2];
  return act(() => buttons.find(({ text }) => text === choice)!.onPress?.());
}

describe("SyncPanel", () => {
  afterEach(() => jest.restoreAllMocks());

  it("says in words why sync could not start", async () => {
    await renderPanel(statusWith({ type: "idle" }), {}, new AppError("sync.unreachable"));

    expect(await screen.findByText("Sync could not start: Couldn't reach the sync server")).toBeTruthy();
  });

  it("offers joining a space to a device in none", async () => {
    await renderPanel(statusWith({ type: "notEnrolled" }));

    expect(await screen.findByLabelText("Pairing code")).toBeTruthy();
  });

  it("shows an up-to-date device's state in words, with what waits to upload", async () => {
    await renderPanel(statusWith({ type: "idle" }, { pending: 2, held: 1 }));

    expect(await screen.findByText("Up to date")).toBeTruthy();
    expect(screen.getByText("Not synced since the app started")).toBeTruthy();
    expect(screen.getByText("3 changes wait to upload")).toBeTruthy();
  });

  it("counts what waits to transfer as files, since audio and video wait beside images", async () => {
    await renderPanel(statusWith({ type: "idle" }, { uploads: 1, fetches: 2 }));

    expect(await screen.findByText("1 file waits to upload")).toBeTruthy();
    expect(screen.getByText("2 files wait to download")).toBeTruthy();
  });

  it("says apart which changes wait for the server's operator and which for an app update", async () => {
    await renderPanel(statusWith({ type: "idle" }, { pending: 1, heldForSpace: 2, heldForApp: 1 }));

    expect(await screen.findByText("1 change waits to upload")).toBeTruthy();
    expect(screen.getByText("2 changes wait until whoever runs the sync server allows them")).toBeTruthy();
    expect(screen.getByText("1 change waits until this app is updated")).toBeTruthy();
  });

  it.each<[string, Partial<SyncStatus>, RegExp[]]>([
    [
      "a change only a newer app can read",
      { hold: { lane: "hot", seq: 5, reason: "updateRequired" } },
      [/Update the app, and sync resumes from there/],
    ],
    [
      "a damaged change, with the command that drops it",
      { hold: { lane: "cold", seq: 17, reason: "corruptEnvelope" } },
      [/damaged change this app can't read \(cold 17\)/, /^koloda-server drop-envelope .* cold 17$/, /space ids/],
    ],
    ["a full space", { isOverQuota: true }, [/The space is full/]],
    ["changes that wait for the server's clock", { pushResumesAt: Date.UTC(2026, 9, 10) }, [/wait to upload until/]],
  ])("names %s while sync is otherwise up to date", async (_case, overrides, texts) => {
    await renderPanel(statusWith({ type: "idle" }, overrides));

    expect(await screen.findByText("Up to date")).toBeTruthy();
    for (const text of texts) expect(screen.getByText(text)).toBeTruthy();
  });

  it("syncs at once when the user asks", async () => {
    const syncNudge = jest.fn();
    await renderPanel(statusWith({ type: "idle" }), { syncNudge });

    await fireEvent.press(await screen.findByText("Sync now"));

    expect(syncNudge).toHaveBeenCalledTimes(1);
  });

  it("shows how much of the space is left to download while it downloads", async () => {
    await renderPanel(statusWith({ type: "bootstrapping" }, { lagHot: 4, lagCold: 6 }));

    expect(await screen.findByText("Downloading the space")).toBeTruthy();
    expect(screen.getByText("10 changes left to download")).toBeTruthy();
  });

  it("says why sync stopped instead of the stop's name", async () => {
    await renderPanel(statusWith({ type: "stopped", stop: { reason: "unreachable" } }));

    expect(await screen.findByText("Sync stopped")).toBeTruthy();
    expect(screen.getByText("The sync server can't be reached. Sync retries on its own.")).toBeTruthy();
    expect(screen.queryByText(/unreachable/)).toBeNull();
  });

  it("shows an error stop's diagnostic as details under the message", async () => {
    await renderPanel(statusWith({ type: "stopped", stop: { reason: "error", message: "socket closed" } }));

    expect(await screen.findByText("Sync stopped because of an error and retries on its own.")).toBeTruthy();
    expect(screen.getByText("socket closed")).toBeTruthy();
  });

  it("leaves the space only once confirmed, then offers joining one", async () => {
    const syncDetach = jest.fn(() => Promise.resolve(JSON.stringify(statusWith({ type: "notEnrolled" }))));
    await renderPanel(statusWith({ type: "idle" }), {
      syncDevices: () => Promise.resolve("[]"),
      syncDetach,
    });

    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    await fireEvent.press(await screen.findByText("Leave the space"));
    expect(alert.mock.lastCall?.[1]).toMatch(/stops syncing/);
    expect(syncDetach).not.toHaveBeenCalled();

    await answer(alert, "Leave");

    expect(await screen.findByLabelText("Pairing code")).toBeTruthy();
    expect(syncDetach).toHaveBeenCalledTimes(1);
  });

  it("shows why leaving failed and stays in the space", async () => {
    await renderPanel(statusWith({ type: "idle" }), {
      syncDevices: () => Promise.resolve("[]"),
      syncDetach: () => Promise.reject({ tag: "App", inner: { code: "sync.unreachable" } }),
    });

    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    await fireEvent.press(await screen.findByText("Leave the space"));
    await answer(alert, "Leave");

    expect(await screen.findByText("Couldn't reach the sync server")).toBeTruthy();
    expect(screen.getByText("Up to date")).toBeTruthy();
  });

  it("has a device the server no longer knows leave first, since an attached device cannot join", async () => {
    await renderPanel(statusWith({ type: "stopped", stop: { reason: "unknownDevice" } }));

    expect(await screen.findByText("Leave the space")).toBeTruthy();
    expect(screen.queryByText("Sync now")).toBeNull();
    expect(screen.queryByLabelText("Pairing code")).toBeNull();
  });

  it.each<[string, SyncState]>([
    ["left or was removed", { type: "stopped", stop: { reason: "revoked" } }],
    ["was left out by a restore", { type: "stopped", stop: { reason: "restored" } }],
  ])("offers a device that %s to join again, instead of its status", async (_case, state) => {
    await renderPanel(statusWith(state));

    expect(await screen.findByLabelText("Pairing code")).toBeTruthy();
    expect(screen.queryByText("Sync now")).toBeNull();
  });

  it("asks a phone that joined with data of its own to add or replace it, recommending Replace for a likely copy", async () => {
    const joined = { mode: "used", knownIds: 3, status: statusWith({ type: "importPending" }) };
    await renderPanel(statusWith({ type: "notEnrolled" }), {
      getSettings: () => Promise.resolve("null"),
      syncPreview: () => Promise.resolve(JSON.stringify({ spaceName: "Home", counts: {}, bytes: 0 })),
      syncJoin: () => Promise.resolve(JSON.stringify(joined)),
    });

    await fireEvent.changeText(await screen.findByLabelText("Server address"), "https://sync.example");
    await fireEvent.changeText(screen.getByLabelText("Pairing code"), "ABCD-1234");
    await fireEvent.press(screen.getByText("Show the space"));
    await fireEvent.press(await screen.findByText("Join"));

    expect(await screen.findByText(/looks like a copy/)).toBeTruthy();
    expect(screen.getByText("Replace (recommended)")).toBeTruthy();
    expect(screen.getByText("Add")).toBeTruthy();
  });

  it("asks again after a restart, without the copy warning, and lets the phone leave instead", async () => {
    await renderPanel(statusWith({ type: "importPending" }));

    expect(await screen.findByText(/already has data/)).toBeTruthy();
    expect(screen.getByText("Replace")).toBeTruthy();
    expect(screen.getByText("Leave the space")).toBeTruthy();
    expect(screen.queryByText("Sync now")).toBeNull();
  });

  it("replaces this phone's data only once confirmed, then shows the space's status", async () => {
    let current = statusWith({ type: "importPending" });
    const syncImport = jest.fn((_mode: string) => {
      current = statusWith({ type: "bootstrapping" });
      return Promise.resolve(JSON.stringify(current));
    });
    await renderPanel(current, {
      syncImport,
      syncStatus: () => Promise.resolve(JSON.stringify(current)),
      syncDevices: () => Promise.resolve("[]"),
    });

    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    await fireEvent.press(await screen.findByText("Replace"));
    expect(alert.mock.lastCall?.[0]).toMatch(/will be deleted/);
    expect(syncImport).not.toHaveBeenCalled();

    await answer(alert, "Delete and replace");

    expect(await screen.findByText("Downloading the space")).toBeTruthy();
    expect(syncImport.mock.calls.map(([mode]) => JSON.parse(mode))).toEqual(["replace"]);
  });

  it("shows why a choice failed and keeps asking", async () => {
    await renderPanel(statusWith({ type: "importPending" }), {
      syncImport: () => Promise.reject({ tag: "App", inner: { code: "sync.unreachable" } }),
    });

    await fireEvent.press(await screen.findByText("Add"));

    expect(await screen.findByText("Couldn't reach the sync server")).toBeTruthy();
    expect(screen.getByText("Add")).toBeTruthy();
  });

  it("continues after a restore that replaces this phone's data only once confirmed", async () => {
    let current = statusWith({ type: "stopped", stop: { reason: "authoritativeRestore" } });
    const syncAcceptRestore = jest.fn(() => {
      current = statusWith({ type: "bootstrapping" });
      return Promise.resolve(JSON.stringify(current));
    });
    await renderPanel(current, {
      syncAcceptRestore,
      syncStatus: () => Promise.resolve(JSON.stringify(current)),
      syncDevices: () => Promise.resolve("[]"),
    });

    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    expect(await screen.findByText(/restored from a backup/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Continue"));
    expect(alert.mock.lastCall?.[0]).toMatch(/Changes made here since the backup are lost/);
    expect(syncAcceptRestore).not.toHaveBeenCalled();

    await answer(alert, "Replace");

    expect(await screen.findByText("Downloading the space")).toBeTruthy();
    expect(syncAcceptRestore).toHaveBeenCalledTimes(1);
  });

  it("shows why continuing after a restore failed and keeps waiting", async () => {
    await renderPanel(statusWith({ type: "stopped", stop: { reason: "authoritativeRestore" } }), {
      syncAcceptRestore: () => Promise.reject({ tag: "App", inner: { code: "sync.unreachable" } }),
      syncDevices: () => Promise.resolve("[]"),
    });

    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    await fireEvent.press(await screen.findByText("Continue"));
    await answer(alert, "Replace");

    expect(await screen.findByText("Couldn't reach the sync server")).toBeTruthy();
    expect(screen.getByText("Sync stopped")).toBeTruthy();
  });
});

import type { SyncStatus } from "@koloda/app";
import { queryKeys } from "@koloda/core-react";
import type { I18nContext } from "@lingui/react";
import { QueryClient, QueryObserver, skipToken } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react-native";
import { fakeFacade } from "../test/fake-facade";
import { memoryPreferences } from "../test/memory-preferences";
import { startSync, SYNC_START_KEY, syncStartQuery } from "./start-sync";

jest.mock("../../modules/koloda-secrets", () => ({ registerSecretVault: jest.fn() }));

const t = ((descriptor: unknown) => String(descriptor)) as I18nContext["_"];

describe("startSync", () => {
  it("applies each batch of engine events to the query cache, then asks for the next", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    client.setQueryData(queryKeys.lessons.all(), "cached");
    let askedAgain!: () => void;
    const isAskedAgain = new Promise<void>((resolve) => (askedAgain = resolve));
    const batches = [[JSON.stringify({ type: "changed", kinds: ["cards"] })]];
    const facade = fakeFacade({
      syncStart: () => Promise.resolve(JSON.stringify({ state: { type: "idle" } })),
      syncEvents: () => {
        const batch = batches.shift();
        if (batch) return Promise.resolve(batch);
        askedAgain();
        return new Promise(() => {});
      },
    });

    await startSync(facade, client, t, memoryPreferences());
    await isAskedAgain;

    expect(client.getQueryState(queryKeys.lessons.all())?.isInvalidated).toBe(true);
  });

  it("logs an event that fails and applies the ones after it", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    client.setQueryData(queryKeys.lessons.all(), "cached");
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    let askedAgain!: () => void;
    const isAskedAgain = new Promise<void>((resolve) => (askedAgain = resolve));
    const batches = [["not json"], [JSON.stringify({ type: "changed", kinds: ["cards"] })]];
    const facade = fakeFacade({
      syncStart: () => Promise.resolve(JSON.stringify({ state: { type: "idle" } })),
      syncEvents: () => {
        const batch = batches.shift();
        if (batch) return Promise.resolve(batch);
        askedAgain();
        return new Promise(() => {});
      },
    });

    await startSync(facade, client, t, memoryPreferences());
    await isAskedAgain;

    expect(error).toHaveBeenCalledWith("[sync] event not applied: not json", expect.any(SyntaxError));
    expect(client.getQueryState(queryKeys.lessons.all())?.isInvalidated).toBe(true);
    error.mockRestore();
  });

  it("reports the image policy and the network before it starts the engine", async () => {
    const calls: string[] = [];
    const facade = fakeFacade({
      syncSetImageDownloads: (json: string) => void calls.push(`policy ${json}`),
      syncStart: () => {
        calls.push("start");
        return Promise.resolve(JSON.stringify({ state: { type: "idle" } }));
      },
    });

    await startSync(facade, new QueryClient(), t, memoryPreferences({ "koloda:image-policy": "whenShown" }));

    expect(calls).toEqual(['policy {"policy":"whenShown","mediaPolicy":"unmetered","isMetered":true}', "start"]);
  });
});

describe("syncStartQuery", () => {
  it("starts sync once, though every query is invalidated after the start", async () => {
    const client = new QueryClient();
    const start = jest.fn(() => Promise.resolve({} as SyncStatus));
    const error = jest.spyOn(console, "error");
    const boot = new QueryObserver(client, syncStartQuery(start, true));
    // WHY: the Sync screen observes the start with skipToken, which a refetch would call.
    const panel = new QueryObserver(client, { queryKey: SYNC_START_KEY, queryFn: skipToken });
    const unsubscribe = [boot.subscribe(() => {}), panel.subscribe(() => {})];

    await waitFor(() => expect(boot.getCurrentResult().isSuccess).toBe(true));
    await client.invalidateQueries();

    expect(start).toHaveBeenCalledTimes(1);
    expect(panel.getCurrentResult().error).toBeNull();
    expect(error).not.toHaveBeenCalled();
    unsubscribe.forEach((stop) => stop());
    error.mockRestore();
  });
});

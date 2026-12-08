import { queryKeys } from "@koloda/core-react";
import type { I18nContext } from "@lingui/react";
import { QueryClient } from "@tanstack/react-query";
import { fakeFacade } from "../test/fake-facade";
import { memoryPreferences } from "../test/memory-preferences";
import { startSync } from "./start-sync";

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

import { queryKeys } from "@koloda/core-react";
import { QueryClient } from "@tanstack/react-query";
import { applySyncEvent } from "./sync-events";

function primedClient() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  for (const key of [
    queryKeys.lessons.all(),
    queryKeys.decks.all(),
    queryKeys.attachments.file("a"),
    queryKeys.attachments.file("b"),
    queryKeys.attachments.rows(["a"]),
  ]) {
    client.setQueryData(key, "cached");
  }
  return client;
}

const isStale = (client: QueryClient, key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;

describe("applySyncEvent", () => {
  it("refreshes the queries a synced kind feeds", () => {
    const client = primedClient();

    applySyncEvent(client, { type: "changed", kinds: ["cards"] });

    expect(isStale(client, queryKeys.lessons.all())).toBe(true);
    expect(isStale(client, queryKeys.decks.all())).toBe(false);
  });

  it("refreshes the file of each attachment the engine fetched, and no other, and the rows that give their kinds", () => {
    const client = primedClient();

    applySyncEvent(client, { type: "attachmentsFetched", ids: ["a"] });

    expect(isStale(client, queryKeys.attachments.file("a"))).toBe(true);
    expect(isStale(client, queryKeys.attachments.file("b"))).toBe(false);
    expect(isStale(client, queryKeys.attachments.rows(["a"]))).toBe(true);
  });

  it("logs an engine error", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});

    applySyncEvent(primedClient(), { type: "error", message: "server unreachable" });

    expect(error).toHaveBeenCalledWith("[sync] server unreachable");
    error.mockRestore();
  });
});

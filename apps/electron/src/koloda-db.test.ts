import { describe, expect, it } from "vitest";
import { command } from "./koloda-db";
import type { KolodaDb } from "./koloda-db";

describe("command", () => {
  it("revives the timestamps of the addon's JSON", async () => {
    const db = { call: async () => [{ id: "deck-1", createdAt: "2026-11-13T10:00:00.000Z" }] } as unknown as KolodaDb;

    const decks = await command(db, "get_decks", null);

    expect(decks[0]?.createdAt).toEqual(new Date("2026-11-13T10:00:00.000Z"));
  });
});

import { describe, expect, it } from "vitest";
import { conversationHasTurns, conversationIsUnread, getLatestRunId, toConversationListItem } from "./conversations";

describe("conversationHasTurns", () => {
  it("is false for missing, empty, or prompt-only state", () => {
    expect(conversationHasTurns(undefined)).toBe(false);
    expect(conversationHasTurns(null)).toBe(false);
    expect(conversationHasTurns("opaque")).toBe(false);
    expect(conversationHasTurns({})).toBe(false);
    expect(conversationHasTurns({ messages: [] })).toBe(false);
    expect(conversationHasTurns({ messages: [], runs: {} })).toBe(false);
    expect(conversationHasTurns({ promptInput: "draft text", messages: [] })).toBe(false);
  });

  it("is true when stored messages exist", () => {
    expect(conversationHasTurns({ messages: [{ id: "m1" }] })).toBe(true);
  });

  it("is true when runs exist and messages are not an array", () => {
    expect(conversationHasTurns({ runs: { r1: { status: "success" } } })).toBe(true);
  });
});

describe("getLatestRunId", () => {
  const EARLY = "2026-07-01T10:00:00.000Z";
  const LATE = "2026-07-01T11:00:00.000Z";

  it.each([
    ["no runs", {}, undefined],
    // WHY: desktop and mobile save `state` with sorted keys, so the latest run can sit anywhere.
    ["the latest run first", { "b-late": { startedAt: LATE }, "z-early": { startedAt: EARLY } }, "b-late"],
    ["the latest run last", { "z-early": { startedAt: EARLY }, "b-late": { startedAt: LATE } }, "b-late"],
    ["a Date and a string", { "b-late": { startedAt: new Date(LATE) }, "z-early": { startedAt: EARLY } }, "b-late"],
    ["a tie", { "b-first": { startedAt: LATE }, "a-second": { startedAt: LATE } }, "a-second"],
    ["a missing startedAt", { "b-dated": { startedAt: EARLY }, "z-undated": {} }, "b-dated"],
    ["an unparsable startedAt", { "b-dated": { startedAt: EARLY }, "z-bad": { startedAt: "soon" } }, "b-dated"],
    ["only undated runs", { r1: {}, r2: null }, "r2"],
  ])("%s → %s", (_name, runs, expected) => {
    expect(getLatestRunId(runs)).toBe(expected);
  });
});

describe("conversationIsUnread", () => {
  it.each([
    ["missing state", undefined, false],
    ["no runs", { messages: [], runs: {} }, false],
    ["latest run read", { runs: { r1: {}, r2: {} }, lastReadRunId: "r2" }, false],
    ["latest run not read", { runs: { r1: {}, r2: {} }, lastReadRunId: "r1" }, true],
    [
      "latest-started run read, with a later key",
      {
        runs: {
          "b-late": { startedAt: "2026-07-01T11:00:00.000Z" },
          "z-early": { startedAt: "2026-07-01T10:00:00.000Z" },
        },
        lastReadRunId: "b-late",
      },
      false,
    ],
    ["never read", { runs: { r1: { status: "success" } }, lastReadRunId: null }, true],
    // WHY: restore turns a saved streaming run into an interrupted one, which is finished.
    ["saved streaming run", { runs: { r1: { status: "streaming" } }, lastReadRunId: null }, true],
  ])("%s → %s", (_name, state, expected) => {
    expect(conversationIsUnread(state)).toBe(expected);
  });
});

describe("toConversationListItem", () => {
  it("maps hasTurns and isUnread from state and omits state", () => {
    const createdAt = new Date(1);
    const withTurns = toConversationListItem({
      id: "c1",
      title: "hello",
      state: { messages: [{ id: "m1" }], runs: { r1: {} }, lastReadRunId: null },
      createdAt,
      updatedAt: null,
    });
    expect(withTurns).toEqual({
      id: "c1",
      title: "hello",
      createdAt,
      updatedAt: null,
      hasTurns: true,
      isUnread: true,
    });
    expect("state" in withTurns).toBe(false);

    const draft = toConversationListItem({
      id: "c2",
      title: null,
      state: { messages: [], promptInput: "soon" },
      createdAt,
      updatedAt: createdAt,
    });
    expect(draft.hasTurns).toBe(false);
  });
});

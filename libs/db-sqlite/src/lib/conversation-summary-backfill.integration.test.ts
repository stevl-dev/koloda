import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { conversationHasTurns, conversationIsUnread } from "@koloda/app";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestDb } from "../test/test-helpers";
import { createTestDb } from "../test/test-helpers";

const MIGRATIONS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../crates/koloda/src/migrations");

// WHY: each migration runs once, on rows saved before it, so the test reruns its UPDATE on rows written afterwards.
function backfillStatement(file: string): string {
  const sql = readFileSync(resolve(MIGRATIONS_DIR, file), "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  const statement = sql.split(";").find((part) => part.trim().startsWith("UPDATE conversations"));
  if (!statement) throw new Error(`${file} has no UPDATE conversations statement`);
  return statement;
}

const EARLY = "2026-07-01T10:00:00.000Z";
const LATE = "2026-07-01T11:00:00.000Z";
// WHY: desktop and mobile save `runs` with sorted keys, so the run that started last can come first.
const OUT_OF_ORDER_RUNS = { "b-late": { startedAt: LATE }, "z-early": { startedAt: EARLY } };

const STATES: Array<[string, string]> = [
  ["no runs and no messages", JSON.stringify({})],
  ["messages only", JSON.stringify({ messages: [{ id: "m-1" }] })],
  ["empty messages and runs", JSON.stringify({ messages: [], runs: {} })],
  ["runs as an array", JSON.stringify({ runs: [{ id: "r-1" }] })],
  ["messages that are not an array", JSON.stringify({ messages: "x", runs: { "r-1": {} }, lastReadRunId: "r-1" })],
  ["the last run read", JSON.stringify({ runs: { "r-1": {}, "r-2": {} }, lastReadRunId: "r-2" })],
  ["an earlier run read", JSON.stringify({ runs: { "r-1": {}, "r-2": {} }, lastReadRunId: "r-1" })],
  ["no lastReadRunId", JSON.stringify({ runs: { "r-1": {} } })],
  ["a null lastReadRunId", JSON.stringify({ runs: { "r-1": {} }, lastReadRunId: null })],
  ["a null state", "null"],
  ["a string state", JSON.stringify("text")],
  ["the latest-started run first and read", JSON.stringify({ runs: OUT_OF_ORDER_RUNS, lastReadRunId: "b-late" })],
  ["the latest-started run first and unread", JSON.stringify({ runs: OUT_OF_ORDER_RUNS, lastReadRunId: "z-early" })],
  [
    "runs a millisecond apart",
    JSON.stringify({
      runs: { "b-late": { startedAt: "2026-07-01T10:00:00.001Z" }, "z-early": { startedAt: EARLY } },
      lastReadRunId: "b-late",
    }),
  ],
  [
    "a tie",
    JSON.stringify({
      runs: { "b-first": { startedAt: LATE }, "a-second": { startedAt: LATE } },
      lastReadRunId: "a-second",
    }),
  ],
  [
    "a missing startedAt",
    JSON.stringify({ runs: { "b-dated": { startedAt: EARLY }, "z-undated": {} }, lastReadRunId: "b-dated" }),
  ],
  [
    "an unparsable startedAt",
    JSON.stringify({
      runs: { "b-dated": { startedAt: EARLY }, "z-bad": { startedAt: "soon" } },
      lastReadRunId: "b-dated",
    }),
  ],
  [
    "a numeric startedAt",
    JSON.stringify({
      runs: { "b-dated": { startedAt: EARLY }, "z-number": { startedAt: 1 } },
      lastReadRunId: "b-dated",
    }),
  ],
  [
    "a run that is a string",
    JSON.stringify({ runs: { "b-dated": { startedAt: EARLY }, "z-text": "x" }, lastReadRunId: "b-dated" }),
  ],
  ["text that is not JSON", "{"],
];

function expected(text: string) {
  let state: unknown;
  try {
    state = JSON.parse(text);
  } catch {
    return { hasTurns: false, isUnread: false };
  }
  return { hasTurns: conversationHasTurns(state), isUnread: conversationIsUnread(state) };
}

describe("V20 and V21 conversation summary backfill", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    await testDb.close();
  });

  it("sets each row's summary as conversationHasTurns and conversationIsUnread compute it from its state", async () => {
    const { db } = testDb;
    for (const [name, text] of STATES) {
      const { hasTurns, isUnread } = expected(text);
      // Both columns start wrong, so a row the UPDATE skips fails the comparison.
      await db.run(`INSERT INTO conversations (id, state, created_at, has_turns, is_unread) VALUES (?, ?, 1, ?, ?)`, [
        name,
        text,
        hasTurns ? 0 : 1,
        isUnread ? 0 : 1,
      ]);
    }

    await db.run(backfillStatement("V20__conversation_summary.sql"));
    await db.run(backfillStatement("V21__conversation_unread_by_start.sql"));

    const rows = (await db.all("SELECT id, has_turns AS hasTurns, is_unread AS isUnread FROM conversations")) as Array<{
      id: string;
      hasTurns: number;
      isUnread: number;
    }>;
    const actual = Object.fromEntries(
      rows.map((row) => [row.id, { hasTurns: row.hasTurns === 1, isUnread: row.isUnread === 1 }]),
    );
    expect(actual).toEqual(Object.fromEntries(STATES.map(([name, text]) => [name, expected(text)])));
  });
});

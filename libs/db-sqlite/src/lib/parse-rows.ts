import { TIMESTAMP_FIELD_KEYS } from "@koloda/app/db";
import type { z } from "zod";
import type { SqlRow, SqlValue } from "./db";

// INVARIANT: these key sets mirror how the shared V*.sql series stores each column (agents/DB.md).
// Do not trim keys that look unused — on-disk rows depend on every branch below.
// DATE_KEYS derives from the shared TIMESTAMP_FIELD_KEYS so both hosts convert the
// same fields (native twin: `fromWire` in libs/native-host/src/lib/wire.ts).
// WHY: a NULL column reads as null, so a card row with NULL scheduling fails its schema, as it fails the native read
// (crates/koloda/src/repo/cards.rs). No writer stores NULL there; the V1 columns are nullable only by history.
// WHY: "state" is in JSON_KEYS for conversations.state, which is JSON text; cards.state and reviews.state are
// integers, which the string check below lets through.
const DATE_KEYS: ReadonlySet<string> = new Set(TIMESTAMP_FIELD_KEYS);
const JSON_KEYS = new Set(["content", "state", "tags"]);
const BOOL_KEYS = new Set(["isIgnored", "isSuspended", "isLocked", "hasTurns", "isUnread"]);

function asNumber(value: SqlValue): number {
  return Number(value);
}

function mapSqliteRow(row: SqlRow): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value == null) {
      mapped[key] = null;
      continue;
    }
    if (DATE_KEYS.has(key) && (typeof value === "number" || typeof value === "bigint")) {
      mapped[key] = new Date(asNumber(value));
      continue;
    }
    if (JSON_KEYS.has(key) && typeof value === "string") {
      mapped[key] = JSON.parse(value);
      continue;
    }
    if (BOOL_KEYS.has(key)) {
      mapped[key] = value === 1;
      continue;
    }
    if (typeof value === "bigint") {
      mapped[key] = Number(value);
      continue;
    }
    mapped[key] = value;
  }
  return mapped;
}

export function parseRow<S extends z.ZodType>(schema: S, row: unknown): z.infer<S> {
  if (row == null) throw new Error("no row returned");
  const mapped = typeof row === "object" ? mapSqliteRow(row as SqlRow) : row;
  const parsed = schema.safeParse(mapped);
  // WHY: a stored row outside today's rules is a failed read, not invalid input. A plain Error takes the
  // operation's code in `throwKnownError`, as a serde failure takes it in Rust `throw_known_error`; a ZodError
  // would pass through with no catalog code.
  if (!parsed.success) throw new Error(`Stored row does not match its schema: ${parsed.error.message}`);
  return parsed.data;
}

export function parseRows<S extends z.ZodType>(schema: S, rows: unknown[]): z.infer<S>[] {
  return rows.map((row) => parseRow(schema, row));
}

export function parseRowOrNull<S extends z.ZodType>(schema: S, row: unknown | null | undefined): z.infer<S> | null {
  return row == null ? null : parseRow(schema, row);
}

export function parseRowOrUndefined<S extends z.ZodType>(
  schema: S,
  row: unknown | null | undefined,
): z.infer<S> | undefined {
  return row == null ? undefined : parseRow(schema, row);
}

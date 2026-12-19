export const FSRS_NEW = 0;
export const FSRS_LEARNING = 1;
export const FSRS_REVIEW = 2;
export const FSRS_RELEARNING = 3;

export function nowMs() {
  return Date.now();
}

export function toUnixMs(value: Date | string | number) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return new Date(value).getTime();
}

export function placeholders(count: number) {
  return Array.from({ length: count }, () => "?").join(", ");
}

// WHY: SQLite binds at most 32,766 values in one statement, so a write over a user's selection binds it in slices.
// Native writes the same operations in cohorts of 1,000 (`crates/koloda/src/repo/entries.rs`, `cards.rs`).
const IDS_PER_STATEMENT = 1_000;

export function idSlices<T>(ids: T[]): T[][] {
  const slices: T[][] = [];
  for (let start = 0; start < ids.length; start += IDS_PER_STATEMENT) {
    slices.push(ids.slice(start, start + IDS_PER_STATEMENT));
  }
  return slices;
}

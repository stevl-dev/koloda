// Entry tags, shared by all cards of an entry. Mirrors koloda `domain/tags.rs`;
// `crates/koloda/tests/cases/tags.json` holds the cases both sides answer.

const TAG_SEPARATOR = /\s+/;
const NESTING = "::";

function trimNesting(tag: string): string {
  let trimmed = tag;
  while (trimmed.startsWith(NESTING)) trimmed = trimmed.slice(NESTING.length);
  while (trimmed.endsWith(NESTING)) trimmed = trimmed.slice(0, -NESTING.length);
  return trimmed;
}

/**
 * The tags as stored: split on whitespace, without a leading or trailing `::`, without empties, and without a tag
 * that matches an earlier one ignoring case.
 */
export function normalizeTags(tags: readonly string[]): string[] {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags.flatMap((value) => value.split(TAG_SEPARATOR)).map(trimNesting)) {
    const key = tag.toLowerCase();
    if (tag === "" || seen.has(key)) continue;
    seen.add(key);
    normalized.push(tag);
  }
  return normalized;
}

/** Whether `tag` is `filter` or nested under it, ignoring case: `a` matches `A` and `a::b`, but not `ab`. */
export function isTagMatch(tag: string, filter: string): boolean {
  const key = tag.toLowerCase();
  const filterKey = filter.toLowerCase();
  return key === filterKey || key.startsWith(filterKey + NESTING);
}

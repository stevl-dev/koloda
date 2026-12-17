// Entry tags, shared by all cards of an entry (ENTRIES.md §Tags). Mirrors koloda `domain/tags.rs`;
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

/** The tags after a change: without each tag `remove` matches, children included, then with `add` after them. */
export function changeTags(tags: readonly string[], add: readonly string[], remove: readonly string[]): string[] {
  const removed = normalizeTags(remove);
  const kept = tags.filter((tag) => !removed.some((filter) => isTagMatch(tag, filter)));
  return normalizeTags([...kept, ...add]);
}

/**
 * Each of `tags` in the spelling the entry already holds it in (`own`), else in the one `spellings` holds for it,
 * keyed by its lower case. A tag neither holds is added to `spellings` as written, so a later write takes it too.
 */
export function respellTags(tags: readonly string[], own: readonly string[], spellings: Map<string, string>): string[] {
  return tags.map((tag) => {
    const key = tag.toLowerCase();
    const spelling = own.find((held) => held.toLowerCase() === key) ?? spellings.get(key);
    if (spelling !== undefined) return spelling;
    spellings.set(key, tag);
    return tag;
  });
}

/** The library's tags, one per tag ignoring case in its first spelling, by name ignoring case. */
export function libraryTags(tags: readonly string[]): string[] {
  const spellings = new Map<string, string>();
  respellTags(tags, [], spellings);
  return [...spellings.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, tag]) => tag);
}

//! Entry tags, shared by all cards of an entry (ENTRIES.md §Tags) — mirrors `@koloda/srs` `tags.ts`.
//!
//! `tests/cases/tags.json` holds the cases both sides answer.

use std::collections::HashMap;

const NESTING: &str = "::";

// WHY: splits on JS `\s`, not `char::is_whitespace`, so typed tags split the same on both hosts. The two sets differ
// in two characters: JS has U+FEFF and not U+0085; Rust the opposite.
fn is_tag_separator(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

fn trim_nesting(tag: &str) -> &str {
    let mut trimmed = tag;
    while let Some(rest) = trimmed.strip_prefix(NESTING) {
        trimmed = rest;
    }
    while let Some(rest) = trimmed.strip_suffix(NESTING) {
        trimmed = rest;
    }
    trimmed
}

/// The tags as stored: split on whitespace, without a leading or trailing `::`, without empties, and without a tag
/// that matches an earlier one ignoring case.
pub fn normalize_tags<S: AsRef<str>>(tags: &[S]) -> Vec<String> {
    let mut normalized: Vec<String> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for tag in tags
        .iter()
        .flat_map(|value| value.as_ref().split(is_tag_separator))
        .map(trim_nesting)
    {
        if tag.is_empty() || !seen.insert(tag.to_lowercase()) {
            continue;
        }
        normalized.push(tag.to_string());
    }
    normalized
}

/// Whether `tag` is `filter` or nested under it, ignoring case: `a` matches `A` and `a::b`, but not `ab`.
pub fn is_tag_match(tag: &str, filter: &str) -> bool {
    let key = tag.to_lowercase();
    let filter_key = filter.to_lowercase();
    key == filter_key || key.starts_with(&format!("{filter_key}{NESTING}"))
}

/// The tags after a change: without each tag `remove` matches, children included, then with `add` after them.
pub fn change_tags(tags: &[String], add: &[String], remove: &[String]) -> Vec<String> {
    let removed = normalize_tags(remove);
    let kept = tags
        .iter()
        .filter(|tag| !removed.iter().any(|filter| is_tag_match(tag, filter)))
        .chain(add);
    normalize_tags(&kept.collect::<Vec<_>>())
}

/// Each of `tags` in the spelling the entry already holds it in (`own`), else in the one `spellings` holds for it,
/// keyed by its lower case. A tag neither holds is added to `spellings` as written, so a later write takes it too.
pub fn respell_tags(tags: Vec<String>, own: &[String], spellings: &mut HashMap<String, String>) -> Vec<String> {
    tags.into_iter()
        .map(|tag| {
            let key = tag.to_lowercase();
            match own.iter().find(|held| held.to_lowercase() == key) {
                Some(held) => held.clone(),
                None => spellings.entry(key).or_insert(tag).clone(),
            }
        })
        .collect()
}

/// The library's tags, one per tag ignoring case in its first spelling, by name ignoring case.
pub fn library_tags(tags: Vec<String>) -> Vec<String> {
    let mut spellings = HashMap::new();
    respell_tags(tags, &[], &mut spellings);
    let mut sorted: Vec<(String, String)> = spellings.into_iter().collect();
    // WHY: compares UTF-16 code units, as JS `<` does, so both hosts list tags in one order.
    sorted.sort_by(|(a, _), (b, _)| a.encode_utf16().cmp(b.encode_utf16()));
    sorted.into_iter().map(|(_, tag)| tag).collect()
}

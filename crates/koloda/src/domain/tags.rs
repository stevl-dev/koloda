//! Entry tags, shared by all cards of an entry — mirrors `@koloda/srs` `tags.ts`.
//!
//! `tests/cases/tags.json` holds the cases both sides answer.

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

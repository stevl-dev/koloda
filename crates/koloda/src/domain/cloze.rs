//! Cloze deletions in a field's text, in Anki's syntax — mirrors `@koloda/srs` `cloze.ts`, which also renders them.
//! `tests/cases/cloze.json` holds the cases both sides answer.

use std::collections::BTreeSet;

// INVARIANT: twin of `MAX_CLOZE_NUMBER` in `@koloda/srs` `cloze.ts`.
const MAX_CLOZE_NUMBER: u32 = 500;
const OPENING: &str = "{{c";
const CLOSING: &str = "}}";

/// The numbers of the text's deletions, each once, ascending: one card each. A deletion counts once it closes.
pub fn cloze_numbers(text: &str) -> Vec<u32> {
    let mut numbers = BTreeSet::new();
    let mut open: Vec<Vec<u32>> = Vec::new();
    let mut rest = text;
    while !rest.is_empty() {
        if let Some((list, after)) = opening(rest) {
            open.push(list);
            rest = after;
        } else if let Some(after) = rest.strip_prefix(CLOSING) {
            numbers.extend(open.pop().unwrap_or_default());
            rest = after;
        } else {
            let mut chars = rest.chars();
            chars.next();
            rest = chars.as_str();
        }
    }
    numbers.into_iter().collect()
}

/// The numbers of the `{{c1,2::` that `text` starts with, those in range, and what follows it.
fn opening(text: &str) -> Option<(Vec<u32>, &str)> {
    let (list, after) = text.strip_prefix(OPENING)?.split_once("::")?;
    let is_number = |part: &str| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
    if !list.split(',').all(is_number) {
        return None;
    }
    let numbers = list
        .split(',')
        .filter_map(|part| part.parse().ok())
        .filter(|number| (1..=MAX_CLOZE_NUMBER).contains(number))
        .collect();
    Some((numbers, after))
}

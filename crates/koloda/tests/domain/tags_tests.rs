use std::collections::HashMap;

use koloda::domain::tags::{change_tags, is_tag_match, library_tags, normalize_tags, respell_tags};

use crate::common::cases::{rule_cases, Outcome};

#[test]
fn test_tags_normalize_as_the_shared_cases_say() {
    for case in rule_cases("tags.json", "tags") {
        let tags: Vec<String> = serde_json::from_value(case.input.clone().unwrap()).unwrap();
        let stored = serde_json::to_value(normalize_tags(&tags)).unwrap();
        let observed = Outcome::Accepted { stored: Some(stored) };
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

#[test]
fn test_tags_match_as_the_shared_cases_say() {
    for case in rule_cases("tags.json", "tag-match") {
        let input = case.input.clone().unwrap();
        let tag = input["tag"].as_str().unwrap();
        let filter = input["filter"].as_str().unwrap();
        assert_eq!(
            Outcome::Allowed(is_tag_match(tag, filter)),
            case.expect,
            "{}",
            case.name
        );
    }
}

fn strings(value: &serde_json::Value) -> Vec<String> {
    serde_json::from_value(value.clone()).expect("a case lists tags as strings")
}

#[test]
fn test_tag_changes_as_the_shared_cases_say() {
    for case in rule_cases("tags.json", "tag-changes") {
        let input = case.input.clone().unwrap();
        let changed = change_tags(
            &strings(&input["tags"]),
            &strings(&input["add"]),
            &strings(&input["remove"]),
        );
        let observed = Outcome::Accepted {
            stored: Some(serde_json::to_value(changed).unwrap()),
        };
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

#[test]
fn test_tag_spellings_as_the_shared_cases_say() {
    for case in rule_cases("tags.json", "tag-spellings") {
        let input = case.input.clone().unwrap();
        let mut spellings = HashMap::new();
        respell_tags(strings(&input["library"]), &[], &mut spellings);
        let respelled = respell_tags(strings(&input["tags"]), &strings(&input["own"]), &mut spellings);
        let observed = Outcome::Accepted {
            stored: Some(serde_json::to_value(respelled).unwrap()),
        };
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

#[test]
fn test_library_tags_as_the_shared_cases_say() {
    for case in rule_cases("tags.json", "library-tags") {
        let listed = library_tags(strings(&case.input.clone().unwrap()));
        let observed = Outcome::Accepted {
            stored: Some(serde_json::to_value(listed).unwrap()),
        };
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

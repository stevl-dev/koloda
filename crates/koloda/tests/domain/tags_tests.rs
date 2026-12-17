use koloda::domain::tags::{is_tag_match, normalize_tags};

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

use koloda::domain::cloze::cloze_numbers;
use serde_json::json;

use crate::common::cases::{rule_cases, Outcome};

#[test]
fn test_cloze_numbers_as_the_shared_cases_say() {
    for case in rule_cases("cloze.json", "cloze-numbers") {
        let stored = json!(cloze_numbers(case.input_str()));
        assert_eq!(Outcome::Accepted { stored: Some(stored) }, case.expect, "{}", case.name);
    }
}

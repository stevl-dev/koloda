use koloda::domain::entries::{
    entry_cards, validate_entry_content, InsertEntryData, UpdateEntryValues, MAX_LINKED_FILES,
};
use koloda::domain::templates::{TemplateContent, TemplateField, TemplateLayout, TemplateLayoutItem};
use serde_json::{json, Value};

use crate::common::cases::rule_cases;

const ID: &str = "01900000-0000-7000-8000-000000000001";

/// A template with the case's fields and one layout that shows its first field.
fn one_layout(fields: Vec<TemplateField>) -> TemplateContent {
    let layout = TemplateLayout {
        id: "01900000-0000-7000-8000-0000000000a1".to_string(),
        title: "Card 1".to_string(),
        items: vec![TemplateLayoutItem {
            field: fields.first().expect("the case has a field").id.clone(),
            operation: "display".to_string(),
        }],
    };
    TemplateContent {
        fields,
        layouts: vec![layout],
    }
}

#[test]
fn test_entry_content_rules() {
    // WHY: every template field must be present (ENTRIES.md §Content); a missing key reports field-empty
    // because the UI catalog translates only that code.
    for case in rule_cases("entries.json", "content") {
        let input = case.input.clone().unwrap();
        let fields: Vec<TemplateField> = serde_json::from_value(input["template"].clone()).unwrap();
        let template = one_layout(fields);
        let content = input["content"].clone();

        let insert: InsertEntryData =
            serde_json::from_value(json!({ "deckId": ID, "templateId": ID, "content": content })).unwrap();
        let observed = case.observe(insert.validate(&template), || Value::Null);
        assert_eq!(observed, case.expect, "insert: {}", case.name);
        let update: UpdateEntryValues = serde_json::from_value(json!({ "content": content })).unwrap();
        let observed = case.observe(update.validate(&template), || Value::Null);
        assert_eq!(observed, case.expect, "update: {}", case.name);
    }
}

#[test]
fn test_card_layout_rules() {
    for case in rule_cases("entries.json", "card-layouts") {
        let input = case.input.clone().unwrap();
        let template: TemplateContent = serde_json::from_value(input["template"].clone()).unwrap();
        let content = serde_json::from_value(input["content"].clone()).unwrap();

        let observed = case.observe(validate_entry_content(&content, &template), || {
            // A card of a cloze layout reads "<layout id> <number>".
            let ids: Vec<String> = entry_cards(&template.layouts, &content)
                .into_iter()
                .map(|card| match card.cloze_number {
                    0 => card.layout.id.clone(),
                    number => format!("{} {number}", card.layout.id),
                })
                .collect();
            json!(ids)
        });
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

/// Not shared cases, since 201 different ids cannot be written with `repeat`; the TypeScript twin is in
/// `libs/srs/src/lib/entries.test.ts`.
#[test]
fn test_linked_file_limit() {
    let fields = json!([{ "id": ID, "title": "Front", "type": "text", "isRequired": true }]);
    let template = one_layout(serde_json::from_value(fields).unwrap());
    let link = |index: usize| format!("![](attachment:{index:064x})");
    let validate = |links: &[String]| {
        let content = serde_json::from_value(json!({ ID: { "text": links.join(" ") } })).unwrap();
        validate_entry_content(&content, &template).map_err(|error| error.code)
    };
    let mut links: Vec<String> = (0..MAX_LINKED_FILES).map(link).collect();
    links.extend(links.clone());
    assert_eq!(validate(&links), Ok(()), "a file linked twice counts once");

    links.push(link(MAX_LINKED_FILES));

    assert_eq!(
        validate(&links),
        Err("validation.entries.content.too-many-files".to_string())
    );
}

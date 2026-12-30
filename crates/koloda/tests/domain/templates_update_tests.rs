use koloda::app::error::error_codes;
use koloda::domain::templates::{
    TemplateContent, TemplateField, TemplateLayout, TemplateLayoutItem, UpdateTemplateValues,
};

use crate::common::cases::{rule_cases, Outcome};

fn content(fields: Vec<TemplateField>) -> TemplateContent {
    let items = fields
        .iter()
        .map(|field| TemplateLayoutItem {
            field: field.id.clone(),
            operation: "display".to_string(),
        })
        .collect();
    layouts_content(fields, vec!["01900000-0000-7000-8000-0000000000a1".to_string()], items)
}

fn layouts_content(
    fields: Vec<TemplateField>,
    layout_ids: Vec<String>,
    items: Vec<TemplateLayoutItem>,
) -> TemplateContent {
    let layouts = layout_ids
        .into_iter()
        .enumerate()
        .map(|(index, id)| TemplateLayout {
            id,
            title: format!("Card {}", index + 1),
            items: items.clone(),
        })
        .collect();
    TemplateContent { fields, layouts }
}

#[test]
fn test_locked_template_update_rules() {
    for case in rule_cases("templates.json", "locked-update") {
        let input = case.input.clone().unwrap();
        let original = content(serde_json::from_value(input["original"].clone()).unwrap());
        let values = UpdateTemplateValues {
            title: "Updated Template".to_string(),
            content: content(serde_json::from_value(input["updated"].clone()).unwrap()),
            notes: None,
        };

        let observed = match values.validate(Some(&original)) {
            Ok(()) => Outcome::Allowed(true),
            Err(error) if error.code == error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED => {
                assert_eq!(
                    error.details, None,
                    "{}: the message alone explains the rejection",
                    case.name
                );
                Outcome::Allowed(false)
            }
            Err(error) => Outcome::Rejected { code: error.code },
        };
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

#[test]
fn test_locked_template_layout_rules() {
    let fields: Vec<TemplateField> = serde_json::from_value(serde_json::json!([
        { "id": "01900000-0000-7000-8000-000000000001", "title": "Front", "type": "text", "isRequired": true },
    ]))
    .unwrap();
    // "<id> cloze" is a cloze layout.
    let layouts = |specs: &serde_json::Value| {
        let specs: Vec<String> = serde_json::from_value(specs.clone()).unwrap();
        let layouts = specs
            .iter()
            .enumerate()
            .map(|(index, spec)| {
                let (id, operation) = spec.split_once(' ').unwrap_or((spec, "display"));
                TemplateLayout {
                    id: id.to_string(),
                    title: format!("Card {}", index + 1),
                    items: vec![TemplateLayoutItem {
                        field: fields[0].id.clone(),
                        operation: operation.to_string(),
                    }],
                }
            })
            .collect();
        TemplateContent {
            fields: fields.clone(),
            layouts,
        }
    };
    for case in rule_cases("templates.json", "locked-layouts") {
        let input = case.input.clone().unwrap();
        let original = layouts(&input["original"]);
        let values = UpdateTemplateValues {
            title: "Updated Template".to_string(),
            content: layouts(&input["updated"]),
            notes: None,
        };

        let observed = match values.validate(Some(&original)) {
            Ok(()) => Outcome::Allowed(true),
            Err(error) if error.code == error_codes::VALIDATION_TEMPLATES_UPDATE_LOCKED => Outcome::Allowed(false),
            Err(error) => Outcome::Rejected { code: error.code },
        };
        assert_eq!(observed, case.expect, "{}", case.name);
    }
}

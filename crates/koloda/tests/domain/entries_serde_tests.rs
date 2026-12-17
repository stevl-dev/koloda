use koloda::domain::cards::CardContentField;
use koloda::domain::entries::{
    AddEntriesItemError, AddEntriesItemResult, Entry, InsertEntryData, UpdateEntryData, UpdateEntryValues,
};
use serde_json::{json, Value};

fn entry_fixture() -> Entry {
    Entry {
        id: "01900000-0000-7000-8000-00000000002b".to_string(),
        deck_id: "01900000-0000-7000-8000-000000000007".to_string(),
        template_id: "01900000-0000-7000-8000-000000000003".to_string(),
        source_id: Some("anki:1234567890".to_string()),
        content: [(
            "1".to_string(),
            CardContentField {
                text: "front".to_string(),
            },
        )]
        .into_iter()
        .collect(),
        tags: vec!["japanese::grammar".to_string()],
        created_at: 1_699_999_000_000,
        updated_at: Some(1_700_000_400_000),
    }
}

/// Pins the JSON the host hands the renderer for an entry row: camelCase keys and RFC 3339 timestamps. Mirrored by
/// `Entry` in `@koloda/srs`.
#[test]
fn test_entry_serializes_wire_shape() {
    assert_eq!(
        serde_json::to_value(entry_fixture()).unwrap(),
        json!({
            "id": "01900000-0000-7000-8000-00000000002b",
            "deckId": "01900000-0000-7000-8000-000000000007",
            "templateId": "01900000-0000-7000-8000-000000000003",
            "sourceId": "anki:1234567890",
            "content": { "1": { "text": "front" } },
            "tags": ["japanese::grammar"],
            "createdAt": "2023-11-14T21:56:40+00:00",
            "updatedAt": "2023-11-14T22:20:00+00:00",
        })
    );

    let mut entry = entry_fixture();
    entry.source_id = None;
    entry.updated_at = None;
    let value = serde_json::to_value(&entry).unwrap();
    for key in ["sourceId", "updatedAt"] {
        assert_eq!(value.get(key), Some(&Value::Null), "{key} must be present and null");
    }
}

#[test]
fn test_entry_json_round_trips() {
    let back: Entry = serde_json::from_value(serde_json::to_value(entry_fixture()).unwrap()).unwrap();
    assert_eq!(back, entry_fixture());
}

fn valid_insert_payload() -> Value {
    json!({
        "deckId": "01900000-0000-7000-8000-000000000007",
        "templateId": "01900000-0000-7000-8000-000000000003",
        "content": { "1": { "text": "front" } },
    })
}

#[test]
fn test_insert_entry_data_input_shapes() {
    let reject: &[(&str, &str, Option<Value>)] = &[
        ("missing deckId", "deckId", None),
        ("missing templateId", "templateId", None),
        ("missing content", "content", None),
        ("mistyped content", "content", Some(json!("not-an-object"))),
        ("mistyped text", "content", Some(json!({ "1": { "text": 123 } }))),
        ("null templateId", "templateId", Some(json!(null))),
        ("mistyped sourceId", "sourceId", Some(json!(1))),
    ];
    for (label, field, offending) in reject {
        let mut payload = valid_insert_payload();
        match offending {
            None => {
                payload.as_object_mut().unwrap().remove(*field);
            }
            Some(value) => payload[*field] = value.clone(),
        }
        assert!(
            serde_json::from_value::<InsertEntryData>(payload).is_err(),
            "{label} must fail"
        );
    }

    let mut extra = valid_insert_payload();
    extra["unknownField"] = json!("ignored");
    let data: InsertEntryData = serde_json::from_value(extra).expect("extra fields must be tolerated");
    assert_eq!(data.source_id, None, "an absent source id is None");

    let mut with_source = valid_insert_payload();
    with_source["sourceId"] = json!("anki:1");
    let data: InsertEntryData = serde_json::from_value(with_source).unwrap();
    assert_eq!(data.source_id.as_deref(), Some("anki:1"));
}

#[test]
fn test_update_entry_values_input_shapes() {
    let content = json!({ "1": { "text": "front" }, "2": { "text": "back" } });
    let cases: &[(&str, Value, bool)] = &[
        ("missing content", json!({}), false),
        (
            "extra field",
            json!({ "content": content, "unknownField": "ignored" }),
            true,
        ),
        ("content wrong type", json!({ "content": "not-an-object" }), false),
        (
            "nested text wrong type",
            json!({ "content": { "1": { "text": 123 } } }),
            false,
        ),
    ];
    for (label, payload, ok) in cases {
        let result = serde_json::from_value::<UpdateEntryValues>(payload.clone());
        assert_eq!(result.is_ok(), *ok, "{label}");
    }
}

#[test]
fn test_update_entry_data_wire_envelope() {
    let data: UpdateEntryData = serde_json::from_value(json!({
        "id": "01900000-0000-7000-8000-000000000005",
        "values": { "content": { "1": { "text": "updated" } } },
    }))
    .expect("canonical update payload should deserialize");
    assert_eq!(data.id, "01900000-0000-7000-8000-000000000005");
    assert_eq!(data.values.content["1"].text, "updated");

    // The `values` envelope is required as a whole.
    serde_json::from_value::<UpdateEntryData>(json!({ "id": "01900000-0000-7000-8000-000000000005" })).unwrap_err();
    serde_json::from_value::<UpdateEntryData>(json!({ "id": "01900000-0000-7000-8000-000000000005", "values": {} }))
        .unwrap_err();
}

/// Pins the batch-add wire shape: success items serialize as `{}` (no `error` key) and `details` is omitted when
/// absent, so the TS mirror's `InsertEntriesResponse = Array<{ error?: … }>` stays truthful.
#[test]
fn test_add_entries_response_serializes_wire_shape() {
    let response = vec![
        AddEntriesItemResult { error: None },
        AddEntriesItemResult {
            error: Some(AddEntriesItemError {
                code: "validation.entries.content.no-cards".to_string(),
                details: None,
            }),
        },
        AddEntriesItemResult {
            error: Some(AddEntriesItemError {
                code: "db.add".to_string(),
                details: Some("boom".to_string()),
            }),
        },
    ];

    assert_eq!(
        serde_json::to_value(&response).unwrap(),
        json!([
            {},
            { "error": { "code": "validation.entries.content.no-cards" } },
            { "error": { "code": "db.add", "details": "boom" } },
        ])
    );
}

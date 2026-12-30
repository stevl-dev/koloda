use koloda::domain::decks::{Deck, InsertDeckData, UpdateDeckData};
use serde_json::json;

fn deck_fixture() -> Deck {
    Deck {
        id: "01900000-0000-7000-8000-000000000005".to_string(),
        title: "German".to_string(),
        algorithm_id: "01900000-0000-7000-8000-000000000001".to_string(),
        template_id: "01900000-0000-7000-8000-000000000002".to_string(),
        notes: None,
        description: None,
        parent_id: Some("01900000-0000-7000-8000-000000000004".to_string()),
        created_at: 1_699_999_000_000,
        updated_at: Some(1_700_000_400_000),
    }
}

/// Pins the exact JSON the NAPI layer hands the renderer for a deck row:
/// camelCase keys, timestamps as RFC 3339 strings, empty `notes` left out as web's rows leave it out.
#[test]
fn test_deck_serializes_wire_shape() {
    let value = serde_json::to_value(deck_fixture()).unwrap();

    assert_eq!(
        value,
        json!({
            "id": "01900000-0000-7000-8000-000000000005",
            "title": "German",
            "algorithmId": "01900000-0000-7000-8000-000000000001",
            "templateId": "01900000-0000-7000-8000-000000000002",
            "parentId": "01900000-0000-7000-8000-000000000004",
            "createdAt": "2023-11-14T21:56:40+00:00",
            "updatedAt": "2023-11-14T22:20:00+00:00",
        })
    );
}

/// WHY: `updatedAt` and `parentId` are `null`, not omitted, when unset, as web's Zod rows give them.
#[test]
fn test_deck_serializes_null_updated_at_and_parent() {
    let mut deck = deck_fixture();
    deck.updated_at = None;
    deck.parent_id = None;

    let value = serde_json::to_value(&deck).unwrap();

    assert_eq!(value["updatedAt"], serde_json::Value::Null);
    assert_eq!(value["parentId"], serde_json::Value::Null);
    assert_eq!(value.as_object().unwrap().len(), 7, "key set must not change");
}

#[test]
fn test_deck_json_round_trips() {
    let value = serde_json::to_value(deck_fixture()).unwrap();

    let back: Deck = serde_json::from_value(value).unwrap();

    assert_eq!(back, deck_fixture());
}

#[test]
fn test_deck_input_shapes() {
    // All three insert fields are non-Option: presence is required.
    let payload = json!({ "title": "German", "algorithmId": "01900000-0000-7000-8000-000000000001", "templateId": "01900000-0000-7000-8000-000000000002" });
    for field in ["title", "algorithmId", "templateId"] {
        let mut missing = payload.clone();
        missing.as_object_mut().unwrap().remove(field);
        assert!(
            serde_json::from_value::<InsertDeckData>(missing).is_err(),
            "{field} is required"
        );
    }
    serde_json::from_value::<InsertDeckData>(payload).expect("canonical insert payload should deserialize");

    // The update `values` envelope is required as a whole.
    serde_json::from_value::<UpdateDeckData>(json!({ "id": "01900000-0000-7000-8000-000000000005" })).unwrap_err();
    assert!(
        serde_json::from_value::<UpdateDeckData>(
            json!({ "id": "01900000-0000-7000-8000-000000000005", "values": { "title": "x" } })
        )
        .is_err(),
        "values needs algorithmId and templateId too"
    );
}

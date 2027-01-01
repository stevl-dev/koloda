use koloda::domain::cards::Card;
use koloda::domain::entries::EntryContentField;
use serde_json::{json, Value};

/// Full-field card used as the base for wire-shape and round-trip pins.
fn card_fixture() -> Card {
    Card {
        id: "01900000-0000-7000-8000-00000000002a".to_string(),
        entry_id: "01900000-0000-7000-8000-00000000002b".to_string(),
        layout_id: "01900000-0000-7000-8000-0000000000a1".to_string(),
        cloze_number: 0,
        deck_id: "01900000-0000-7000-8000-000000000007".to_string(),
        template_id: "01900000-0000-7000-8000-000000000003".to_string(),
        content: [
            (
                "1".to_string(),
                EntryContentField {
                    text: "front".to_string(),
                },
            ),
            (
                "2".to_string(),
                EntryContentField {
                    text: "back".to_string(),
                },
            ),
        ]
        .into_iter()
        .collect(),
        tags: vec!["japanese::grammar".to_string()],
        state: 2,
        due_at: Some(1_700_000_000_000),
        stability: 12.5,
        stability_fast: 3.25,
        difficulty: 4.75,
        scheduled_days: 0.5,
        learning_steps: 1,
        reps: 3,
        lapses: 1,
        last_reviewed_at: Some(1_699_999_400_000),
        is_suspended: true,
        created_at: 1_699_999_000_000,
        updated_at: Some(1_700_000_400_000),
    }
}

/// Pins the exact JSON the NAPI layer hands the renderer for a card row:
/// camelCase keys, content keyed by template-field id, and all timestamps as
/// RFC 3339 strings — not the i64 millis the struct stores. Mirrored by
/// `Card` in `@koloda/srs`.
#[test]
fn test_card_serializes_wire_shape() {
    let value = serde_json::to_value(card_fixture()).unwrap();

    assert_eq!(
        value,
        json!({
            "id": "01900000-0000-7000-8000-00000000002a",
            "entryId": "01900000-0000-7000-8000-00000000002b",
            "layoutId": "01900000-0000-7000-8000-0000000000a1",
            "clozeNumber": 0,
            "deckId": "01900000-0000-7000-8000-000000000007",
            "templateId": "01900000-0000-7000-8000-000000000003",
            "content": { "1": { "text": "front" }, "2": { "text": "back" } },
            "tags": ["japanese::grammar"],
            "state": 2,
            "dueAt": "2023-11-14T22:13:20+00:00",
            "stability": 12.5,
            "stabilityFast": 3.25,
            "difficulty": 4.75,
            "scheduledDays": 0.5,
            "learningSteps": 1,
            "reps": 3,
            "lapses": 1,
            "lastReviewedAt": "2023-11-14T22:03:20+00:00",
            "isSuspended": true,
            "createdAt": "2023-11-14T21:56:40+00:00",
            "updatedAt": "2023-11-14T22:20:00+00:00",
        })
    );
}

/// WHY: unset optionals serialize as `null`, not omitted keys.
/// `stability`/`stabilityFast`/`difficulty` are numbers (untouched is `0`), never JSON null.
#[test]
fn test_card_serializes_null_optional_fields() {
    let mut card = card_fixture();
    card.due_at = None;
    card.last_reviewed_at = None;
    card.updated_at = None;

    let value = serde_json::to_value(&card).unwrap();

    for key in ["dueAt", "lastReviewedAt", "updatedAt"] {
        assert_eq!(value.get(key), Some(&Value::Null), "{key} must be present and null");
    }
    assert_eq!(value.get("stability"), Some(&json!(12.5)));
    assert_eq!(value.get("stabilityFast"), Some(&json!(3.25)));
    assert_eq!(value.get("difficulty"), Some(&json!(4.75)));
    assert_eq!(value.as_object().unwrap().len(), 21, "key set must not change");
}

#[test]
fn test_card_rejects_null_stability_and_difficulty() {
    let value = serde_json::to_value(card_fixture()).unwrap();

    for key in ["stability", "stabilityFast", "difficulty"] {
        let mut payload = value.clone();
        payload[key] = json!(null);
        assert!(
            serde_json::from_value::<Card>(payload).is_err(),
            "{key}: JSON null must fail (twin of z.number())"
        );
    }
}

#[test]
fn test_card_deserializes_omitted_stability_and_difficulty_as_zero() {
    let mut omitted = serde_json::to_value(card_fixture()).unwrap();
    omitted.as_object_mut().unwrap().remove("stability");
    omitted.as_object_mut().unwrap().remove("stabilityFast");
    omitted.as_object_mut().unwrap().remove("difficulty");
    let card: Card = serde_json::from_value(omitted).expect("omitted keys default to 0");
    assert!(
        card.stability.abs() < f64::EPSILON,
        "omitted stability should default to 0, got {}",
        card.stability
    );
    assert!(
        card.stability_fast.abs() < f64::EPSILON,
        "omitted stabilityFast should default to 0, got {}",
        card.stability_fast
    );
    assert!(
        card.difficulty.abs() < f64::EPSILON,
        "omitted difficulty should default to 0, got {}",
        card.difficulty
    );
}

#[test]
fn test_card_json_round_trips() {
    let value = serde_json::to_value(card_fixture()).unwrap();

    let back: Card = serde_json::from_value(value).unwrap();

    assert_eq!(back, card_fixture());
}

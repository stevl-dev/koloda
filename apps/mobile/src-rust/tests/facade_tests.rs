//! The façade over a real database file, as the app opens it at startup.

use koloda::app::db::Database;
use koloda::domain::attachments::AddAttachmentData;
use koloda::domain::cards::UpdateCardProgress;
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::seed_ids::{SEED_ALGORITHM_SIMPLE_ID, SEED_TEMPLATE_TYPE_ID};
use koloda::repo;
use koloda_mobile::{KolodaMobile, MobileError};
use serde_json::{json, Value};
use std::num::NonZeroU32;
use std::path::Path;

const FRONT: &str = "01900000-0000-7000-8000-000000000001";
const BACK: &str = "01900000-0000-7000-8000-000000000002";

fn starter_seed() -> String {
    json!({
        "algorithm": {
            "title": "Default",
            "content": {
                "type": "fsrs",
                "retention": 90,
                "weights": "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, 0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869, 0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, 0.5333, 0.3048",
                "isFuzzEnabled": true,
                "learningSteps": [[1, "m"], [10, "m"]],
                "relearningSteps": [[10, "m"]],
                "maximumInterval": 36500,
            },
        },
        "template": {
            "title": "Default",
            "content": {
                "fields": [
                    { "id": FRONT, "title": "Front", "type": "text", "isRequired": true },
                    { "id": BACK, "title": "Back", "type": "text", "isRequired": false },
                ],
                "layouts": [{
                    "id": "01900000-0000-7000-8000-0000000000a1",
                    "title": "Card 1",
                    "items": [
                        { "field": FRONT, "operation": "display" },
                        { "field": BACK, "operation": "reveal" },
                    ],
                }],
            },
        },
        "settings": {
            "interface": { "language": "en", "scheme": "system", "lightTheme": "github-light", "darkTheme": "github-dark", "motion": "system" },
            "learning": {
                "defaults": { "algorithm": SEED_ALGORITHM_SIMPLE_ID, "template": SEED_TEMPLATE_TYPE_ID },
                "dailyLimits": {
                    "total": 100,
                    "untouched": { "value": 20, "counts": true },
                    "learn": { "value": 30, "counts": true },
                    "review": { "value": 50, "counts": true },
                },
                "dayStartsAt": "04:00",
                "learnAheadLimit": [4, 0],
            },
            "hotkeys": {},
        },
    })
    .to_string()
}

// WHY: the app adds no data of its own, so a test writes it through `koloda` on a second connection to the file,
// as a sync would.
fn other_connection(path: &Path) -> Database {
    Database::init(path).expect("second connection")
}

#[tokio::test]
async fn a_new_database_seeds_and_lists_a_deck_with_its_due_cards() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");

    assert_eq!(
        mobile
            .dispatch("get_db_status".into(), "null".into())
            .await
            .expect("status"),
        r#""blank""#
    );
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    assert_eq!(
        mobile
            .dispatch("get_db_status".into(), "null".into())
            .await
            .expect("status after seed"),
        r#""ok""#
    );

    let db = other_connection(&path);
    let deck = repo::decks::add_deck(
        &db,
        serde_json::from_value(
            json!({ "title": "Spanish", "algorithmId": SEED_ALGORITHM_SIMPLE_ID, "templateId": SEED_TEMPLATE_TYPE_ID }),
        )
        .expect("deck data"),
    )
    .expect("add deck");
    let cards: Vec<Value> = ["uno", "dos", "tres"]
        .iter()
        .map(|word| {
            json!({
                "deckId": deck.id,
                "templateId": SEED_TEMPLATE_TYPE_ID,
                "content": { FRONT: { "text": word }, BACK: { "text": "" } },
            })
        })
        .collect();
    repo::entries::add_entries(&db, serde_json::from_value(Value::from(cards)).expect("entry data"))
        .expect("add entries");

    let lessons: Value = serde_json::from_str(
        &mobile
            .dispatch("get_lessons".into(), json!({}).to_string())
            .await
            .expect("lessons"),
    )
    .expect("lessons json");
    let decks = lessons["decks"].as_array().expect("decks array");
    assert_eq!(decks.len(), 1);
    assert_eq!(decks[0]["id"], json!(deck.id));
    assert_eq!(decks[0]["untouched"], 3, "three new cards are due");

    let learning: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "get_settings".into(),
                json!({ "name": "learning".to_string() }).to_string(),
            )
            .await
            .expect("settings"),
    )
    .expect("settings json");
    assert_eq!(learning["content"]["learnAheadLimit"], json!([4, 0]));
    let totals: Value = serde_json::from_str(
        &mobile
            .dispatch("get_todays_review_totals".into(), "null".into())
            .await
            .expect("totals"),
    )
    .expect("totals json");
    assert_eq!(totals["reviewTotals"]["untouched"], 0, "nothing studied yet today");
}

#[tokio::test]
async fn opening_a_database_file_again_returns_the_instance_that_holds_it() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db").to_string_lossy().into_owned();

    let first = KolodaMobile::new(path.clone()).expect("open");
    let again = KolodaMobile::new(path).expect("open again");

    assert!(std::sync::Arc::ptr_eq(&first, &again), "a JS reload gets the same host");
}

#[tokio::test]
async fn a_malformed_payload_rejects_with_the_unknown_app_error() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");

    let err = mobile
        .dispatch("get_lessons".into(), "{".to_string())
        .await
        .expect_err("malformed params");

    let MobileError::App { code, details } = err;
    assert_eq!(code, "unknown");
    assert!(details.is_some(), "the serde message travels as details");
}

#[tokio::test]
async fn an_unknown_command_rejects_with_its_own_app_error() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");

    let err = mobile
        .dispatch("get_nothing".into(), "null".into())
        .await
        .expect_err("unknown command");

    let MobileError::App { code, .. } = err;
    assert_eq!(code, "host.unknown-command");
}

#[tokio::test]
async fn a_settings_patch_changes_its_field_and_keeps_the_rest() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");

    let patch = json!({ "name": "interface", "content": { "scheme": "dark" } }).to_string();
    mobile.dispatch("patch_settings".into(), patch).await.expect("patch");

    let row: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "get_settings".into(),
                json!({ "name": "interface".to_string() }).to_string(),
            )
            .await
            .expect("read"),
    )
    .unwrap();
    assert_eq!(row["content"]["scheme"], "dark");
    assert_eq!(
        row["content"]["lightTheme"], "github-light",
        "a patch leaves the other fields as they were"
    );
}

#[tokio::test]
async fn a_rejected_settings_write_keeps_the_saved_row() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let saved = mobile
        .dispatch(
            "get_settings".into(),
            json!({ "name": "learning".to_string() }).to_string(),
        )
        .await
        .expect("read");
    let mut content: Value = serde_json::from_str::<Value>(&saved).unwrap()["content"].clone();
    content["dailyLimits"]["untouched"]["value"] = json!(101);

    let err = mobile
        .dispatch(
            "set_settings".into(),
            json!({ "name": "learning", "content": content }).to_string(),
        )
        .await
        .expect_err("a counted limit above Total");

    let MobileError::App { code, .. } = err;
    assert_eq!(
        code,
        "validation.settings-learning.daily-limits.untouched-exceeds-total"
    );
    assert_eq!(
        mobile
            .dispatch(
                "get_settings".into(),
                json!({ "name": "learning".to_string() }).to_string()
            )
            .await
            .expect("read again"),
        saved
    );
}

// A 48×48 PNG, small enough to inline.
const SAMPLE_PNG: [u8; 136] = [
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
    0x30, 0x00, 0x00, 0x00, 0x30, 0x08, 0x02, 0x00, 0x00, 0x00, 0xd8, 0x60, 0x6e, 0xd0, 0x00, 0x00, 0x00, 0x4f, 0x49,
    0x44, 0x41, 0x54, 0x78, 0xda, 0xed, 0xd7, 0xb1, 0x0d, 0x00, 0x20, 0x08, 0x04, 0x40, 0x06, 0x63, 0x12, 0x67, 0x67,
    0x12, 0x2b, 0x47, 0x50, 0x12, 0xa3, 0xcd, 0x25, 0x5f, 0x3f, 0xd7, 0x01, 0x51, 0x99, 0xdb, 0xcc, 0x1a, 0xdb, 0xdc,
    0xea, 0x09, 0x20, 0x20, 0x20, 0x20, 0x20, 0xa0, 0x26, 0xe8, 0xe5, 0xb0, 0x93, 0x1e, 0x20, 0x20, 0x20, 0x20, 0x20,
    0xa0, 0x2e, 0xc8, 0xb6, 0x07, 0x02, 0x02, 0x02, 0x02, 0xf2, 0x97, 0x39, 0x3f, 0x80, 0x80, 0x80, 0x80, 0x80, 0xbe,
    0x82, 0x16, 0x06, 0x1f, 0xd2, 0xe2, 0x90, 0x68, 0x05, 0x99, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
];

#[tokio::test]
async fn a_card_image_is_read_from_its_stored_file() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    let bytes = SAMPLE_PNG.to_vec();
    let side = NonZeroU32::new(48);
    let attachment = repo::attachments::add_attachment(
        &other_connection(&path),
        AddAttachmentData {
            bytes: bytes.clone(),
            width: side,
            height: side,
        },
    )
    .expect("add");

    let file = mobile
        .attachment_file(attachment.id.clone())
        .await
        .expect("file")
        .expect("a file");
    assert_eq!(
        file,
        dir.path()
            .join("koloda.db.media")
            .join(&attachment.id)
            .to_string_lossy()
    );
    assert_eq!(std::fs::read(&file).expect("stored file"), bytes);

    for id in ["0".repeat(64), "../../etc".to_string()] {
        let missing = mobile.attachment_file(id.clone()).await.expect("missing");
        assert_eq!(missing, None, "{id} names no attachment the database holds");
    }
}

// A deck of the starter template with one card per word, written as a sync would; returns the deck's id.
fn add_deck_with_cards(db: &Database, words: &[&str]) -> String {
    let deck = repo::decks::add_deck(
        db,
        serde_json::from_value(
            json!({ "title": "Spanish", "algorithmId": SEED_ALGORITHM_SIMPLE_ID, "templateId": SEED_TEMPLATE_TYPE_ID }),
        )
        .expect("deck data"),
    )
    .expect("add deck");
    let cards: Vec<Value> = words
        .iter()
        .map(|word| {
            json!({
                "deckId": deck.id,
                "templateId": SEED_TEMPLATE_TYPE_ID,
                "content": { FRONT: { "text": word }, BACK: { "text": "" } },
            })
        })
        .collect();
    repo::entries::add_entries(db, serde_json::from_value(Value::from(cards)).expect("entry data"))
        .expect("add entries");
    deck.id.to_string()
}

#[tokio::test]
async fn a_deck_lists_its_cards_and_each_card_reads_its_template() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let db = other_connection(&path);
    let deck_id = add_deck_with_cards(&db, &["uno", "dos"]);
    add_deck_with_cards(&db, &["one"]);

    let cards: Value = serde_json::from_str(
        &mobile
            .dispatch("get_cards".into(), json!({ "deckId": deck_id }).to_string())
            .await
            .expect("cards"),
    )
    .expect("cards json");
    let mut fronts: Vec<&str> = cards
        .as_array()
        .expect("cards array")
        .iter()
        .map(|card| card["content"][FRONT]["text"].as_str().unwrap())
        .collect();
    fronts.sort_unstable();
    assert_eq!(fronts, ["dos", "uno"], "only the deck's own cards");

    let template: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "get_template".into(),
                json!({ "id": cards[0]["templateId"].as_str().unwrap().to_string() }).to_string(),
            )
            .await
            .expect("template"),
    )
    .expect("template json");
    assert_eq!(template["content"]["fields"][0]["id"], FRONT);
    let missing = mobile
        .dispatch(
            "get_template".into(),
            json!({ "id": "01900000-0000-7000-8000-00000000ffff".to_string() }).to_string(),
        )
        .await
        .expect("missing");
    assert_eq!(missing, "null", "a template the database lacks reads as null");
}

#[tokio::test]
async fn card_counts_list_each_deck_with_its_number_of_cards() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let db = other_connection(&path);
    let two = add_deck_with_cards(&db, &["uno", "dos"]);
    let one = add_deck_with_cards(&db, &["one"]);

    let counts: Value = serde_json::from_str(
        &mobile
            .dispatch("get_card_counts".into(), "null".into())
            .await
            .expect("counts"),
    )
    .expect("counts json");

    let mut counts: Vec<(String, i64)> = counts
        .as_array()
        .expect("counts array")
        .iter()
        .map(|row| {
            (
                row["deckId"].as_str().unwrap().to_string(),
                row["count"].as_i64().unwrap(),
            )
        })
        .collect();
    counts.sort_unstable_by_key(|(_, count)| *count);
    assert_eq!(counts, [(one, 1), (two, 2)]);
}

// Grades a card with the given rating at the given time, as a lesson on another device would.
fn grade(db: &Database, card_id: &str, rating: i32, reviewed_at: i64) {
    repo::lessons::submit_lesson_result(
        db,
        LessonResultData {
            card: UpdateCardProgress {
                id: card_id.to_string(),
                state: 2,
                due_at: reviewed_at + 86_400_000,
                stability: 5.0,
                stability_fast: 0.0,
                difficulty: 5.0,
                scheduled_days: 1.0,
                learning_steps: 0,
                reps: 1,
                lapses: 0,
                last_reviewed_at: Some(reviewed_at),
            },
            review: InsertReviewData {
                card_id: card_id.to_string(),
                rating,
                state: 2,
                due_at: reviewed_at,
                last_reviewed_at: None,
                reviewed_at,
                stability: 5.0,
                stability_fast: 0.0,
                difficulty: 5.0,
                scheduled_days: 1.0,
                learning_steps: 0,
                time: 10,
                is_ignored: false,
            },
        },
    )
    .expect("grade");
}

// Reads a deck's cards through the façade.
async fn deck_cards(mobile: &KolodaMobile, deck_id: &str) -> Vec<Value> {
    let json = mobile
        .dispatch("get_cards".into(), json!({ "deckId": deck_id }).to_string())
        .await
        .expect("cards");
    serde_json::from_str::<Value>(&json)
        .expect("cards json")
        .as_array()
        .expect("cards array")
        .clone()
}

#[tokio::test]
async fn a_card_reads_only_its_own_reviews() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let db = other_connection(&path);
    let deck_id = add_deck_with_cards(&db, &["uno", "dos"]);
    let cards = deck_cards(&mobile, &deck_id).await;
    let (graded, other) = (cards[0]["id"].as_str().unwrap(), cards[1]["id"].as_str().unwrap());
    grade(&db, graded, 1, 1_800_000_000_000);
    grade(&db, graded, 3, 1_800_000_100_000);
    grade(&db, other, 4, 1_800_000_200_000);

    let reviews: Value = serde_json::from_str(
        &mobile
            .dispatch("get_reviews".into(), json!({ "cardId": graded }).to_string())
            .await
            .expect("reviews"),
    )
    .expect("reviews json");
    let ratings: Vec<i64> = reviews
        .as_array()
        .expect("reviews array")
        .iter()
        .map(|r| r["rating"].as_i64().unwrap())
        .collect();
    assert_eq!(ratings, [1, 3], "the card's two reviews, and not the other card's");
}

#[tokio::test]
async fn an_entry_edit_changes_its_cards_content_and_a_blank_required_field_is_refused() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let deck_id = add_deck_with_cards(&other_connection(&path), &["uno"]);
    let id = deck_cards(&mobile, &deck_id).await[0]["entryId"]
        .as_str()
        .unwrap()
        .to_string();

    let edit = |front: &str| {
        json!({ "id": id, "values": { "content": { FRONT: { "text": front }, BACK: { "text": "one" } } } }).to_string()
    };
    let saved: Value = serde_json::from_str(
        &mobile
            .dispatch("update_entry".into(), edit("un"))
            .await
            .expect("update"),
    )
    .expect("entry json");
    assert_eq!(saved["content"][FRONT]["text"], "un");
    assert!(!saved["updatedAt"].is_null(), "an edit stamps the update time");

    let MobileError::App { code, .. } = mobile
        .dispatch("update_entry".into(), edit(""))
        .await
        .expect_err("blank front");
    assert_eq!(code, "validation.entries.content.field-empty");
    assert_eq!(
        deck_cards(&mobile, &deck_id).await[0]["content"][FRONT]["text"],
        "un",
        "a refused edit keeps the entry"
    );
}

#[tokio::test]
async fn an_entry_added_on_the_phone_puts_its_card_in_its_deck_and_a_blank_required_field_is_refused() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let deck_id = add_deck_with_cards(&other_connection(&path), &[]);
    let add = |front: &str| {
        json!({
            "deckId": deck_id,
            "templateId": SEED_TEMPLATE_TYPE_ID,
            "content": { FRONT: { "text": front }, BACK: { "text": "" } },
        })
        .to_string()
    };

    let added: Value =
        serde_json::from_str(&mobile.dispatch("add_entry".into(), add("uno")).await.expect("add")).expect("entry json");
    let MobileError::App { code, .. } = mobile
        .dispatch("add_entry".into(), add(""))
        .await
        .expect_err("blank front");
    assert_eq!(code, "validation.entries.content.field-empty");

    let cards = deck_cards(&mobile, &deck_id).await;
    assert_eq!(cards.len(), 1, "only the valid entry made a card");
    assert_eq!(cards[0]["entryId"], added["id"]);
    assert_eq!(cards[0]["state"], 0, "a new card is untouched");
}

#[tokio::test]
async fn entries_added_together_each_get_their_own_answer() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let deck_id = add_deck_with_cards(&other_connection(&path), &[]);
    let card = |front: &str| {
        json!({
            "deckId": deck_id,
            "templateId": SEED_TEMPLATE_TYPE_ID,
            "content": { FRONT: { "text": front }, BACK: { "text": "" } },
        })
    };

    let response: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "add_entries".into(),
                json!([card("uno"), card(""), card("dos")]).to_string(),
            )
            .await
            .expect("add"),
    )
    .expect("response json");

    let errors: Vec<bool> = response
        .as_array()
        .expect("response array")
        .iter()
        .map(|item| item.get("error").is_some())
        .collect();
    assert_eq!(errors, [false, true, false], "only the blank entry is refused");
    assert_eq!(deck_cards(&mobile, &deck_id).await.len(), 2);
}

#[tokio::test]
async fn a_deck_reads_by_its_id_and_a_missing_one_reads_as_null() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let deck_id = add_deck_with_cards(&other_connection(&path), &[]);

    let deck: Value = serde_json::from_str(
        &mobile
            .dispatch("get_deck".into(), json!({ "id": deck_id.clone() }).to_string())
            .await
            .expect("deck"),
    )
    .expect("deck json");
    assert_eq!(deck["id"], deck_id.as_str());
    let missing = mobile
        .dispatch(
            "get_deck".into(),
            json!({ "id": "01900000-0000-7000-8000-00000000ffff".to_string() }).to_string(),
        )
        .await
        .expect("missing");
    assert_eq!(missing, "null");
}

// Reads a card's reviews through the façade.
async fn card_reviews(mobile: &KolodaMobile, card_id: &str) -> Vec<Value> {
    let json = mobile
        .dispatch("get_reviews".into(), json!({ "cardId": card_id }).to_string())
        .await
        .expect("reviews");
    serde_json::from_str::<Value>(&json)
        .expect("reviews json")
        .as_array()
        .expect("reviews array")
        .clone()
}

#[tokio::test]
async fn deleting_an_entry_removes_its_card_and_reviews_and_keeps_the_rest() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let db = other_connection(&path);
    let deck_id = add_deck_with_cards(&db, &["uno", "dos"]);
    let cards = deck_cards(&mobile, &deck_id).await;
    let (deleted, kept) = (cards[0]["id"].as_str().unwrap(), cards[1]["id"].as_str().unwrap());
    grade(&db, deleted, 3, 1_800_000_000_000);

    mobile
        .dispatch(
            "delete_entries".into(),
            json!({ "ids": [cards[0]["entryId"]] }).to_string(),
        )
        .await
        .expect("delete");

    let left = deck_cards(&mobile, &deck_id).await;
    assert_eq!(left.len(), 1);
    assert_eq!(left[0]["id"], kept);
    assert!(
        card_reviews(&mobile, deleted).await.is_empty(),
        "the deleted card's reviews go with it"
    );
}

#[tokio::test]
async fn resetting_progress_makes_a_graded_card_untouched_and_removes_its_reviews() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let db = other_connection(&path);
    let deck_id = add_deck_with_cards(&db, &["uno"]);
    let id = deck_cards(&mobile, &deck_id).await[0]["id"]
        .as_str()
        .unwrap()
        .to_string();
    grade(&db, &id, 3, 1_800_000_000_000);

    let reset: Value = serde_json::from_str(
        &mobile
            .dispatch("reset_card_progress".into(), json!({ "id": id }).to_string())
            .await
            .expect("reset"),
    )
    .expect("card json");

    assert_eq!(reset["state"], 0);
    assert!(reset["dueAt"].is_null(), "an untouched card has no due time");
    assert_eq!(reset["content"][FRONT]["text"], "uno", "the content stays");
    assert!(card_reviews(&mobile, &id).await.is_empty());
}

#[tokio::test]
async fn deleting_several_entries_removes_only_their_cards() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let deck_id = add_deck_with_cards(&other_connection(&path), &["uno", "dos", "tres"]);
    let cards = deck_cards(&mobile, &deck_id).await;
    let ids: Vec<&Value> = cards.iter().map(|card| &card["id"]).collect();
    let entries: Vec<&Value> = cards.iter().map(|card| &card["entryId"]).collect();

    mobile
        .dispatch(
            "delete_entries".into(),
            json!({ "ids": [entries[0], entries[2]] }).to_string(),
        )
        .await
        .expect("delete");

    let left = deck_cards(&mobile, &deck_id).await;
    assert_eq!(left.len(), 1);
    assert_eq!(&left[0]["id"], ids[1]);
}

#[tokio::test]
async fn a_deck_added_on_the_phone_lists_with_the_seeded_algorithm_and_template_and_a_blank_title_is_refused() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");

    let ids = |json: String| -> Vec<Value> {
        let list: Value = serde_json::from_str(&json).expect("list json");
        list.as_array()
            .expect("list array")
            .iter()
            .map(|row| row["id"].clone())
            .collect()
    };
    assert_eq!(
        ids(mobile
            .dispatch("get_algorithms".into(), "null".into())
            .await
            .expect("algorithms")),
        [SEED_ALGORITHM_SIMPLE_ID]
    );
    assert_eq!(
        ids(mobile
            .dispatch("get_templates".into(), "null".into())
            .await
            .expect("templates")),
        [SEED_TEMPLATE_TYPE_ID]
    );

    let add = |title: &str| {
        json!({ "title": title, "algorithmId": SEED_ALGORITHM_SIMPLE_ID, "templateId": SEED_TEMPLATE_TYPE_ID })
            .to_string()
    };
    let added: Value = serde_json::from_str(
        &mobile
            .dispatch("add_deck".into(), add("  Spanish "))
            .await
            .expect("add"),
    )
    .expect("deck json");
    assert_eq!(added["title"], "Spanish", "the title is trimmed");
    let MobileError::App { code, .. } = mobile
        .dispatch("add_deck".into(), add("   "))
        .await
        .expect_err("blank title");
    assert_eq!(code, "validation.common.title.too-short");

    assert_eq!(
        ids(mobile.dispatch("get_decks".into(), "null".into()).await.expect("decks")),
        [added["id"].clone()],
        "only the valid deck was added"
    );
}

#[tokio::test]
async fn a_deck_edit_changes_its_title_and_notes_and_a_blank_title_keeps_the_deck() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let deck_id = add_deck_with_cards(&other_connection(&path), &[]);
    let edit = |title: &str| {
        json!({
            "id": deck_id,
            "values": {
                "title": title,
                "notes": "Verbs first",
                "algorithmId": SEED_ALGORITHM_SIMPLE_ID,
                "templateId": SEED_TEMPLATE_TYPE_ID,
            },
        })
        .to_string()
    };

    let saved: Value = serde_json::from_str(
        &mobile
            .dispatch("update_deck".into(), edit("Italian"))
            .await
            .expect("update"),
    )
    .expect("deck json");
    assert_eq!(saved["title"], "Italian");
    assert_eq!(saved["notes"], "Verbs first");

    let MobileError::App { code, .. } = mobile
        .dispatch("update_deck".into(), edit(" "))
        .await
        .expect_err("blank title");
    assert_eq!(code, "validation.common.title.too-short");
    let decks: Value = serde_json::from_str(&mobile.dispatch("get_decks".into(), "null".into()).await.expect("decks"))
        .expect("decks json");
    assert_eq!(decks[0]["title"], "Italian", "a refused edit keeps the deck");
}

#[tokio::test]
async fn deleting_a_deck_removes_its_cards_and_their_reviews_and_keeps_the_other_decks() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let db = other_connection(&path);
    let deleted = add_deck_with_cards(&db, &["uno", "dos"]);
    let kept = add_deck_with_cards(&db, &["one"]);
    let graded = deck_cards(&mobile, &deleted).await[0]["id"]
        .as_str()
        .unwrap()
        .to_string();
    grade(&db, &graded, 3, 1_800_000_000_000);

    mobile
        .dispatch("delete_deck".into(), json!({ "id": deleted }).to_string())
        .await
        .expect("delete");

    let decks: Value = serde_json::from_str(&mobile.dispatch("get_decks".into(), "null".into()).await.expect("decks"))
        .expect("decks json");
    assert_eq!(decks.as_array().expect("decks array").len(), 1);
    assert_eq!(decks[0]["id"], kept);
    assert!(
        deck_cards(&mobile, &deleted).await.is_empty(),
        "the deck's cards go with it"
    );
    assert!(card_reviews(&mobile, &graded).await.is_empty(), "and their reviews");
    assert_eq!(
        deck_cards(&mobile, &kept).await.len(),
        1,
        "the other deck keeps its card"
    );
}

#[tokio::test]
async fn a_template_edit_saves_its_content_and_a_locked_template_refuses_removing_a_field() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let added = mobile.new_id();
    assert_ne!(added, mobile.new_id(), "each id is new");
    let edit = |fields: Value, items: Value| {
        let layouts = json!([{ "id": "01900000-0000-7000-8000-0000000000a1", "title": "Card 1", "items": items }]);
        json!({
            "id": SEED_TEMPLATE_TYPE_ID,
            "values": { "title": "Words", "notes": "Nouns", "content": { "fields": fields, "layouts": layouts } },
        })
        .to_string()
    };
    let front = json!({ "id": FRONT, "title": "Front", "type": "markdown", "isRequired": true });
    let back = json!({ "id": BACK, "title": "Back", "type": "text", "isRequired": false });
    let extra = json!({ "id": added, "title": "Example", "type": "text", "isRequired": false });

    let saved: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "update_template".into(),
                edit(
                    json!([front, back, extra]),
                    json!([
                        { "field": BACK, "operation": "display" },
                        { "field": FRONT, "operation": "type" },
                        { "field": added, "operation": "reveal" },
                    ]),
                ),
            )
            .await
            .expect("update"),
    )
    .expect("template json");
    assert_eq!(saved["title"], "Words");
    assert_eq!(saved["notes"], "Nouns");
    assert_eq!(saved["content"]["fields"][0]["type"], "markdown");
    assert_eq!(saved["content"]["fields"][2]["id"], added);
    assert_eq!(saved["content"]["layouts"][0]["items"][0]["field"], BACK);

    let db = other_connection(&path);
    let deck_id = add_deck_with_cards(&db, &[]);
    repo::entries::add_entry(
        &db,
        serde_json::from_value(json!({
            "deckId": deck_id,
            "templateId": SEED_TEMPLATE_TYPE_ID,
            "content": { FRONT: { "text": "uno" }, BACK: { "text": "one" }, added.as_str(): { "text": "" } },
        }))
        .expect("entry data"),
    )
    .expect("add entry");
    let MobileError::App { code, .. } = mobile
        .dispatch(
            "update_template".into(),
            edit(
                json!([front, back]),
                json!([{ "field": FRONT, "operation": "display" }, { "field": BACK, "operation": "reveal" }]),
            ),
        )
        .await
        .expect_err("locked");
    assert_eq!(code, "validation.templates.update-locked");
    let kept: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "get_template".into(),
                json!({ "id": SEED_TEMPLATE_TYPE_ID.to_string() }).to_string(),
            )
            .await
            .expect("template"),
    )
    .expect("template json");
    assert_eq!(
        kept["content"]["fields"].as_array().expect("fields").len(),
        3,
        "a refused edit keeps the fields"
    );
    assert_eq!(kept["isLocked"], true);
}

#[tokio::test]
async fn a_template_added_on_the_phone_keeps_its_fields_and_a_clone_copies_the_source_unlocked() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let (front, back) = (mobile.new_id(), mobile.new_id());
    let add = |title: &str| {
        json!({
            "title": title,
            "content": {
                "fields": [
                    { "id": front, "title": "Вопрос", "type": "text", "isRequired": true },
                    { "id": back, "title": "Ответ", "type": "text", "isRequired": true },
                ],
                "layouts": [{
                    "id": "01900000-0000-7000-8000-0000000000a1",
                    "title": "Card 1",
                    "items": [{ "field": front, "operation": "display" }, { "field": back, "operation": "type" }],
                }],
            },
        })
        .to_string()
    };

    let added: Value = serde_json::from_str(
        &mobile
            .dispatch("add_template".into(), add(" Words "))
            .await
            .expect("add"),
    )
    .expect("template json");
    assert_eq!(added["title"], "Words", "the title is trimmed");
    assert_eq!(added["content"]["fields"][0]["id"], front);
    assert_eq!(added["content"]["fields"][1]["title"], "Ответ");
    let MobileError::App { code, .. } = mobile
        .dispatch("add_template".into(), add(" "))
        .await
        .expect_err("blank title");
    assert_eq!(code, "validation.common.title.too-short");

    add_deck_with_cards(&other_connection(&path), &["uno"]);
    let source: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "get_template".into(),
                json!({ "id": SEED_TEMPLATE_TYPE_ID.to_string() }).to_string(),
            )
            .await
            .expect("source"),
    )
    .expect("source json");
    assert_eq!(source["isLocked"], true);
    let cloned: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "clone_template".into(),
                json!({ "sourceId": SEED_TEMPLATE_TYPE_ID, "title": "Copy" }).to_string(),
            )
            .await
            .expect("clone"),
    )
    .expect("clone json");
    assert_ne!(cloned["id"], SEED_TEMPLATE_TYPE_ID);
    assert_eq!(cloned["title"], "Copy");
    assert_eq!(cloned["content"], source["content"]);
    assert_eq!(cloned["isLocked"], false, "the clone has no cards of its own");
    let templates: Value = serde_json::from_str(
        &mobile
            .dispatch("get_templates".into(), "null".into())
            .await
            .expect("templates"),
    )
    .expect("templates json");
    assert_eq!(templates.as_array().expect("templates array").len(), 3);
}

#[tokio::test]
async fn a_template_no_deck_or_card_uses_is_deleted_and_one_a_deck_uses_is_refused() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let clone = |title: &str| {
        let mobile = &mobile;
        let title = title.to_string();
        async move {
            let cloned: Value = serde_json::from_str(
                &mobile
                    .dispatch(
                        "clone_template".into(),
                        json!({ "sourceId": SEED_TEMPLATE_TYPE_ID, "title": title }).to_string(),
                    )
                    .await
                    .expect("clone"),
            )
            .expect("clone json");
            cloned["id"].as_str().expect("clone id").to_string()
        }
    };
    let unused = clone("Unused").await;
    let used = clone("Used").await;
    let deck: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "add_deck".into(),
                json!({ "title": "Spanish", "algorithmId": SEED_ALGORITHM_SIMPLE_ID, "templateId": used }).to_string(),
            )
            .await
            .expect("deck"),
    )
    .expect("deck json");

    let decks: Value = serde_json::from_str(
        &mobile
            .dispatch("get_template_decks".into(), json!({ "id": used.clone() }).to_string())
            .await
            .expect("template decks"),
    )
    .expect("decks json");
    assert_eq!(decks, json!([{ "id": deck["id"], "title": "Spanish" }]));
    let MobileError::App { code, .. } = mobile
        .dispatch("delete_template".into(), json!({ "id": used }).to_string())
        .await
        .expect_err("used by a deck");
    assert_eq!(code, "validation.templates.delete-used");

    mobile
        .dispatch("delete_template".into(), json!({ "id": unused }).to_string())
        .await
        .expect("delete");
    let ids: Vec<Value> = serde_json::from_str::<Value>(
        &mobile
            .dispatch("get_templates".into(), "null".into())
            .await
            .expect("templates"),
    )
    .expect("templates json")
    .as_array()
    .expect("templates array")
    .iter()
    .map(|template| template["id"].clone())
    .collect();
    assert_eq!(ids, [json!(SEED_TEMPLATE_TYPE_ID), json!(used)]);
}

#[tokio::test]
async fn an_algorithm_edit_saves_its_parameters_and_an_invalid_retention_keeps_the_saved_ones() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let read = |json: String| -> Value { serde_json::from_str(&json).expect("algorithm json") };
    let mut content = read(
        mobile
            .dispatch(
                "get_algorithm".into(),
                json!({ "id": SEED_ALGORITHM_SIMPLE_ID.to_string() }).to_string(),
            )
            .await
            .expect("algorithm"),
    )["content"]
        .clone();
    content["retention"] = json!(85);
    content["isFuzzEnabled"] = json!(false);
    content["learningSteps"] = json!([[30, "s"], [5, "m"]]);
    content["relearningSteps"] = json!([]);
    content["maximumInterval"] = json!(365);
    let edit = |content: &Value| {
        json!({ "id": SEED_ALGORITHM_SIMPLE_ID, "values": { "title": "Cramming", "notes": "Short", "content": content } })
            .to_string()
    };

    let saved = read(
        mobile
            .dispatch("update_algorithm".into(), edit(&content))
            .await
            .expect("update"),
    );
    assert_eq!(saved["title"], "Cramming");
    assert_eq!(saved["notes"], "Short");
    assert_eq!(saved["content"]["retention"], 85.0);
    assert_eq!(saved["content"]["isFuzzEnabled"], false);
    assert_eq!(saved["content"]["learningSteps"], content["learningSteps"]);
    assert_eq!(saved["content"]["relearningSteps"], json!([]));
    assert_eq!(saved["content"]["maximumInterval"], 365);

    let mut invalid = content.clone();
    invalid["retention"] = json!(100);
    let MobileError::App { code, .. } = mobile
        .dispatch("update_algorithm".into(), edit(&invalid))
        .await
        .expect_err("retention");
    assert_eq!(code, "validation.algorithm.fsrs.retention");
    let kept = read(
        mobile
            .dispatch(
                "get_algorithm".into(),
                json!({ "id": SEED_ALGORITHM_SIMPLE_ID.to_string() }).to_string(),
            )
            .await
            .expect("algorithm"),
    );
    assert_eq!(
        kept["content"]["retention"], 85.0,
        "a refused edit keeps the parameters"
    );
}

#[tokio::test]
async fn an_algorithm_added_on_the_phone_keeps_its_parameters_and_a_clone_copies_them_without_notes() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let read = |json: String| -> Value { serde_json::from_str(&json).expect("algorithm json") };
    let source = read(
        mobile
            .dispatch(
                "get_algorithm".into(),
                json!({ "id": SEED_ALGORITHM_SIMPLE_ID.to_string() }).to_string(),
            )
            .await
            .expect("source"),
    );
    let add = |title: &str| json!({ "title": title, "content": source["content"] }).to_string();

    let added = read(
        mobile
            .dispatch("add_algorithm".into(), add(" Cramming "))
            .await
            .expect("add"),
    );
    assert_eq!(added["title"], "Cramming", "the title is trimmed");
    assert_eq!(added["content"]["learningSteps"], source["content"]["learningSteps"]);
    let MobileError::App { code, .. } = mobile
        .dispatch("add_algorithm".into(), add(" "))
        .await
        .expect_err("blank title");
    assert_eq!(code, "validation.common.title.too-short");

    mobile
        .dispatch("update_algorithm".into(), json!({ "id": added["id"], "values": { "title": "Cramming", "notes": "Short", "content": added["content"] } })
                .to_string(),)
        .await
        .expect("notes");
    let cloned = read(
        mobile
            .dispatch(
                "clone_algorithm".into(),
                json!({ "sourceId": added["id"], "title": "Copy" }).to_string(),
            )
            .await
            .expect("clone"),
    );
    assert_ne!(cloned["id"], added["id"]);
    assert_eq!(cloned["title"], "Copy");
    assert_eq!(cloned["content"], added["content"]);
    assert!(cloned["notes"].is_null(), "a clone takes no notes");
}

#[tokio::test]
async fn deleting_an_algorithm_moves_its_decks_to_the_successor_and_the_default_is_refused() {
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let read = |json: String| -> Value { serde_json::from_str(&json).expect("json") };
    let cloned = read(
        mobile
            .dispatch(
                "clone_algorithm".into(),
                json!({ "sourceId": SEED_ALGORITHM_SIMPLE_ID, "title": "Cramming" }).to_string(),
            )
            .await
            .expect("clone"),
    );
    let deleted = cloned["id"].as_str().expect("clone id").to_string();
    let deck = read(
        mobile
            .dispatch(
                "add_deck".into(),
                json!({ "title": "Spanish", "algorithmId": deleted, "templateId": SEED_TEMPLATE_TYPE_ID }).to_string(),
            )
            .await
            .expect("deck"),
    );
    assert_eq!(
        read(
            mobile
                .dispatch(
                    "get_algorithm_decks".into(),
                    json!({ "id": deleted.clone() }).to_string()
                )
                .await
                .expect("algorithm decks")
        ),
        json!([{ "id": deck["id"], "title": "Spanish" }])
    );

    let MobileError::App { code, .. } = mobile
        .dispatch(
            "delete_algorithm".into(),
            json!({ "id": SEED_ALGORITHM_SIMPLE_ID, "successorId": deleted }).to_string(),
        )
        .await
        .expect_err("the default");
    assert_eq!(code, "validation.algorithms.delete-default");

    mobile
        .dispatch(
            "delete_algorithm".into(),
            json!({ "id": deleted, "successorId": SEED_ALGORITHM_SIMPLE_ID }).to_string(),
        )
        .await
        .expect("delete");
    let algorithms = read(
        mobile
            .dispatch("get_algorithms".into(), "null".into())
            .await
            .expect("algorithms"),
    );
    assert_eq!(algorithms.as_array().expect("algorithms array").len(), 1);
    let decks = read(mobile.dispatch("get_decks".into(), "null".into()).await.expect("decks"));
    assert_eq!(
        decks[0]["algorithmId"], SEED_ALGORITHM_SIMPLE_ID,
        "the deck moved to the successor"
    );
}

#[derive(Default)]
struct MemoryStore(std::sync::Mutex<std::collections::HashMap<String, String>>);

impl koloda::app::secrets::SecretStore for MemoryStore {
    fn get(&self, key: &str) -> Result<Option<String>, koloda::app::error::AppError> {
        Ok(self.0.lock().unwrap_or_else(|e| e.into_inner()).get(key).cloned())
    }
    fn set(&self, key: &str, value: &str) -> Result<(), koloda::app::error::AppError> {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(key.to_string(), value.to_string());
        Ok(())
    }
    fn remove(&self, key: &str) -> Result<(), koloda::app::error::AppError> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).remove(key);
        Ok(())
    }
}

#[tokio::test]
async fn an_ai_profile_lists_without_its_key_and_only_the_secrets_read_returns_it() {
    koloda::app::secrets::set_test_secret_store(Some(std::sync::Arc::new(MemoryStore::default()))).expect("store");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");

    let added: Value = serde_json::from_str(
        &mobile
            .dispatch(
                "add_ai_profile".into(),
                json!({ "title": "Router", "secrets": { "provider": "openrouter", "apiKey": "sk-first" } }).to_string(),
            )
            .await
            .expect("add"),
    )
    .expect("json");
    let id = added["id"].as_str().expect("id").to_string();
    assert_eq!(added["secrets"]["apiKey"], Value::Null);

    let listed: Value = serde_json::from_str(
        &mobile
            .dispatch("get_ai_profiles".into(), "null".into())
            .await
            .expect("list"),
    )
    .expect("json");
    assert_eq!(
        listed[0]["secrets"]["apiKey"],
        Value::Null,
        "a listed profile never carries its key"
    );
    assert_eq!(listed[0]["hasSecrets"], true);

    mobile
        .dispatch(
            "update_ai_profile".into(),
            json!({ "id": id, "secrets": { "provider": "openrouter", "apiKey": "sk-second" } }).to_string(),
        )
        .await
        .expect("update");
    let secrets: Value = serde_json::from_str(
        &mobile
            .dispatch("get_ai_profile_secrets".into(), json!({ "id": id.clone() }).to_string())
            .await
            .expect("secrets"),
    )
    .expect("json");
    assert_eq!(secrets, json!({ "provider": "openrouter", "apiKey": "sk-second" }));

    mobile
        .dispatch("remove_ai_profile".into(), json!({ "id": id }).to_string())
        .await
        .expect("remove");
    assert_eq!(
        mobile
            .dispatch("get_ai_profile_secrets".into(), json!({ "id": id }).to_string())
            .await
            .expect("secrets after remove"),
        "null"
    );
    koloda::app::secrets::set_test_secret_store(None).expect("reset store");
}

#[tokio::test]
async fn a_conversation_saves_lists_reads_and_deletes() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    let id = mobile.new_id();
    let state = json!({ "schemaVersion": 1, "messages": [{ "id": "m1", "role": "user" }] });

    mobile
        .dispatch(
            "set_conversation".into(),
            json!({ "id": id, "title": "Hello", "state": state, "hasTurns": true, "isUnread": false }).to_string(),
        )
        .await
        .expect("set");
    mobile
        .dispatch(
            "set_conversation".into(),
            json!({ "id": id, "title": "Hello again", "state": state, "hasTurns": true, "isUnread": false })
                .to_string(),
        )
        .await
        .expect("set again");

    let read: Value = serde_json::from_str(
        &mobile
            .dispatch("get_conversation".into(), json!({ "id": id.clone() }).to_string())
            .await
            .expect("get"),
    )
    .expect("json");
    assert_eq!(read["title"], "Hello again", "a second save replaces the first");
    assert_eq!(read["state"], state, "the state comes back as it was saved");
    let listed: Value = serde_json::from_str(
        &mobile
            .dispatch("get_conversations".into(), "null".into())
            .await
            .expect("list"),
    )
    .expect("json");
    assert_eq!(listed.as_array().map(Vec::len), Some(1));
    assert_eq!(listed[0]["id"], id.as_str());

    mobile
        .dispatch("delete_conversation".into(), json!({ "id": id.clone() }).to_string())
        .await
        .expect("delete");
    assert_eq!(
        mobile
            .dispatch("get_conversation".into(), json!({ "id": id }).to_string())
            .await
            .expect("get after delete"),
        "null"
    );
    let listed: Value = serde_json::from_str(
        &mobile
            .dispatch("get_conversations".into(), "null".into())
            .await
            .expect("list"),
    )
    .expect("json");
    assert_eq!(listed, json!([]));
}

async fn seeded(dir: &tempfile::TempDir) -> std::sync::Arc<KolodaMobile> {
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    mobile.dispatch("seed_db".into(), starter_seed()).await.expect("seed");
    mobile
}

#[tokio::test]
async fn an_optimization_outcome_crosses_as_desktops_json() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = seeded(&dir).await;

    mobile.register_algorithm_optimization("run".into());
    let outcome = mobile
        .optimize_algorithm("run".into(), SEED_ALGORITHM_SIMPLE_ID.into())
        .await
        .expect("the run ends");

    let outcome: Value = serde_json::from_str(&outcome).expect("JSON");
    assert_eq!(
        outcome["status"], "notEnoughData",
        "a seeded library has no reviews: {outcome}"
    );
    assert_eq!(
        mobile.algorithm_optimization_progress("run".into()),
        None,
        "an ended run has no progress"
    );
}

#[tokio::test]
async fn an_optimization_cancelled_before_it_starts_resolves_cancelled() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = seeded(&dir).await;

    mobile.register_algorithm_optimization("run".into());
    mobile.cancel_algorithm_optimization("run".into());
    let outcome = mobile
        .optimize_algorithm("run".into(), SEED_ALGORITHM_SIMPLE_ID.into())
        .await
        .expect("a cancelled run is not an error");

    assert_eq!(outcome, r#"{"status":"cancelled"}"#);
}

#[tokio::test]
async fn an_optimization_that_was_not_registered_fails_and_has_no_progress() {
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = seeded(&dir).await;

    let started = mobile
        .optimize_algorithm("unregistered".into(), SEED_ALGORITHM_SIMPLE_ID.into())
        .await;

    assert!(matches!(started, Err(MobileError::App { .. })), "{started:?}");
    assert_eq!(mobile.algorithm_optimization_progress("unregistered".into()), None);
}

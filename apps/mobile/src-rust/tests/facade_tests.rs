//! The façade over a real database file, as the app opens it at startup.

use koloda::app::db::Database;
use koloda::domain::seed_ids::{SEED_ALGORITHM_SIMPLE_ID, SEED_TEMPLATE_TYPE_ID};
use koloda::repo;
use koloda_mobile::{KolodaMobile, MobileError};
use serde_json::{json, Value};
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
async fn the_phone_reads_a_profiles_key_through_its_main_only_command() {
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

    let secrets = mobile
        .dispatch(
            "get_ai_profile_secrets".into(),
            json!({ "id": added["id"] }).to_string(),
        )
        .await;

    koloda::app::secrets::set_test_secret_store(None).expect("reset store");
    assert_eq!(
        serde_json::from_str::<Value>(&secrets.expect("a main-only command")).expect("json"),
        json!({ "provider": "openrouter", "apiKey": "sk-first" })
    );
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

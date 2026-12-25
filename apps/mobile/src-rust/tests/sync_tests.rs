//! Starting the sync engine through the façade, with a vault the host registered first.

mod common;

use std::collections::HashMap;
use std::sync::Mutex;

use koloda::app::db::Database;
use koloda::domain::seed_ids::{SEED_ALGORITHM_SIMPLE_ID, SEED_TEMPLATE_TYPE_ID};
use koloda::repo;
use koloda_mobile::{KolodaMobile, MobileError};
use koloda_mobile_vault::{register_secret_vault, SecretVault, VaultError};
use serde_json::{json, Value};

use common::starter;

#[derive(Default)]
struct MemoryVault(Mutex<HashMap<String, String>>);

impl SecretVault for MemoryVault {
    fn get(&self, key: String) -> Result<Option<String>, VaultError> {
        Ok(self.0.lock().unwrap_or_else(|e| e.into_inner()).get(&key).cloned())
    }
    fn set(&self, key: String, value: String) -> Result<(), VaultError> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).insert(key, value);
        Ok(())
    }
    fn remove(&self, key: String) -> Result<(), VaultError> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).remove(&key);
        Ok(())
    }
}

#[tokio::test]
async fn sync_starts_once_the_host_registered_its_vault_and_reports_a_file_in_no_space() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");

    let started: Value = serde_json::from_str(&mobile.sync_start(starter()).await.expect("start")).expect("json");
    assert_eq!(started["state"], json!({ "type": "notEnrolled" }));

    // A second start, as after a JS reload, reuses the engine.
    let again: Value = serde_json::from_str(&mobile.sync_start(starter()).await.expect("restart")).expect("json");
    assert_eq!(again["state"], json!({ "type": "notEnrolled" }));
    let status: Value = serde_json::from_str(&mobile.sync_status().await.expect("status")).expect("json");
    assert_eq!(status["state"], json!({ "type": "notEnrolled" }));
}

#[tokio::test]
async fn a_background_tick_in_no_space_starts_the_engine_and_syncs_nothing() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");

    let ticked: Value = serde_json::from_str(&mobile.sync_tick(starter()).await.expect("tick")).expect("json");

    assert_eq!(ticked, json!({ "hasRun": false, "isDone": true }));
    let status: Value = serde_json::from_str(&mobile.sync_status().await.expect("status")).expect("json");
    assert_eq!(status["state"], json!({ "type": "notEnrolled" }));
}

#[tokio::test]
async fn a_file_in_no_space_cannot_invite_a_device() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.sync_start(starter()).await.expect("start");

    let error = mobile.sync_issue_pairing().await.expect_err("no space");

    let MobileError::App { code, .. } = error;
    assert_eq!(code, "sync.not-enrolled");
}

#[tokio::test]
async fn a_device_id_that_is_not_a_uuid_is_refused_before_the_server_is_called() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.sync_start(starter()).await.expect("start");

    let error = mobile
        .sync_revoke_device("not-a-device".to_string())
        .await
        .expect_err("bad id");

    let MobileError::App { code, details } = error;
    assert_eq!(code, "unknown");
    assert!(
        details.is_some_and(|details| details.contains("invalid")),
        "the parse error is the details"
    );
}

#[tokio::test]
async fn a_file_in_no_space_has_no_space_to_leave() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.sync_start(starter()).await.expect("start");

    let error = mobile.sync_detach().await.expect_err("no space");

    let MobileError::App { code, .. } = error;
    assert_eq!(code, "sync.not-enrolled");
}

#[tokio::test]
async fn a_file_with_data_of_its_own_goes_on_to_the_server_to_join() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    let settings = json!({
        "interface": {},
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
    });
    let mut seed: Value = serde_json::from_str(&starter()).expect("starter json");
    seed["settings"] = settings.clone();
    mobile.dispatch("seed_db".into(), seed.to_string()).await.expect("seed");
    repo::decks::add_deck(
        &Database::init(&path).expect("second connection"),
        serde_json::from_value(
            json!({ "title": "Spanish", "algorithmId": SEED_ALGORITHM_SIMPLE_ID, "templateId": SEED_TEMPLATE_TYPE_ID }),
        )
        .expect("deck data"),
    )
    .expect("add deck");
    mobile.sync_start(starter()).await.expect("start");

    let join =
        json!({ "serverUrl": "http://sync.example", "code": "ABCD-EFGH", "deviceName": "Phone", "settings": settings });
    let error = mobile.sync_join(join.to_string()).await.expect_err("insecure server");

    // The engine reached the server address, so the phone no longer refuses a used file before Add or Replace.
    let MobileError::App { code, .. } = error;
    assert_eq!(code, "sync.insecure-server-url");
}

#[tokio::test]
async fn a_file_in_no_space_has_no_add_or_replace_to_choose() {
    register_secret_vault(Box::new(MemoryVault::default())).expect("register");
    let dir = tempfile::tempdir().expect("temp dir");
    let mobile = KolodaMobile::new(dir.path().join("koloda.db").to_string_lossy().into_owned()).expect("open");
    mobile.sync_start(starter()).await.expect("start");

    let error = mobile
        .sync_import(json!("add").to_string())
        .await
        .expect_err("no space");

    let MobileError::App { code, .. } = error;
    assert_eq!(code, "sync.not-enrolled");
}

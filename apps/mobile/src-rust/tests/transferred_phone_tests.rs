//! A phone set up from another one: the files came along, and the Keystore key that encrypted the secrets did not, so
//! `KeystoreVault.kt` reads each secret as missing. Its own test binary: the vault registration is process-wide.

mod common;

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use koloda::app::db::Database;
use koloda::app::secrets::set_test_secret_store;
use koloda::repo::sync::{enroll_device, SpaceRole};
use koloda_mobile::KolodaMobile;
use koloda_mobile_vault::{register_secret_vault, registered_vault, SecretVault, VaultError};
use serde_json::{json, Value};
use uuid::Uuid;

use common::starter;

#[derive(Clone, Default)]
struct PhoneVault(Arc<Mutex<HashMap<String, String>>>);

impl PhoneVault {
    fn with<T>(&self, read: impl FnOnce(&mut HashMap<String, String>) -> T) -> T {
        read(&mut self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

impl SecretVault for PhoneVault {
    fn get(&self, key: String) -> Result<Option<String>, VaultError> {
        Ok(self.with(|secrets| secrets.get(&key).cloned()))
    }
    fn set(&self, key: String, value: String) -> Result<(), VaultError> {
        self.with(|secrets| secrets.insert(key, value));
        Ok(())
    }
    fn remove(&self, key: String) -> Result<(), VaultError> {
        self.with(|secrets| secrets.remove(&key));
        Ok(())
    }
}

async fn profiles(mobile: &KolodaMobile) -> Value {
    let json = mobile
        .dispatch("get_ai_profiles".into(), "null".into())
        .await
        .expect("the profiles list");
    serde_json::from_str(&json).expect("json")
}

#[tokio::test]
async fn a_phone_without_the_secrets_of_the_one_it_came_from_leaves_the_space_and_lists_its_profiles() {
    let vault = PhoneVault::default();
    register_secret_vault(Box::new(vault.clone())).expect("register");
    // INVARIANT: before any command, so AI keys go to the test's vault; `koloda` would write them to the computer's real
    // keyring otherwise.
    set_test_secret_store(Some(registered_vault().expect("a vault is registered"))).expect("AI keys use the vault");
    let dir = tempfile::tempdir().expect("temp dir");
    let path = dir.path().join("koloda.db");
    let mobile = KolodaMobile::new(path.to_string_lossy().into_owned()).expect("open");
    let profile = json!({ "title": "Mine", "secrets": { "provider": "openai", "apiKey": "sk-test" } });
    mobile
        .dispatch("add_ai_profile".into(), profile.to_string())
        .await
        .expect("the profile adds");
    let listed = profiles(&mobile).await;
    assert_eq!(listed[0]["hasSecrets"], true);
    let id = listed[0]["id"].as_str().expect("id");
    assert!(
        vault.with(|secrets| secrets.contains_key(&format!("ai-profile-{id}"))),
        "the key is in the test's vault"
    );
    enroll_device(
        &Database::init(&path).expect("second connection"),
        Uuid::now_v7(),
        Uuid::now_v7(),
        SpaceRole::Joiner,
        Uuid::now_v7(),
        "https://sync.invalid",
    )
    .expect("the file is in a space");
    vault.with(HashMap::clear);

    mobile.sync_start(starter()).await.expect("sync starts");
    let left = mobile
        .sync_detach()
        .await
        .expect("the phone leaves without a server call");

    let status: Value = serde_json::from_str(&left).expect("json");
    assert_eq!(
        status["state"],
        json!({ "type": "stopped", "stop": { "reason": "revoked" } })
    );
    let listed = profiles(&mobile).await;
    assert_eq!(
        (&listed[0]["title"], &listed[0]["hasSecrets"]),
        (&json!("Mine"), &json!(false))
    );
}

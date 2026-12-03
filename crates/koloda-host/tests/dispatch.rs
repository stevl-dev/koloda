use koloda::app::db::Database;
use koloda::app::error::error_codes;
use koloda_host::{command, dispatch, Exposure, HOST_COMMANDS};
use serde_json::{json, Value};

fn db() -> Database {
    Database::in_memory().expect("in-memory database should initialize")
}

fn fsrs_content() -> Value {
    json!({
        "type": "fsrs",
        "retention": 90.0,
        "weights": "0.2,2.3,4,12,6.2,0.65,3.7,2,0.01,1.4,0.7,0.6,0.8,0.64,1,1.32,0.67,3.87,0.44,0.09,1.86,0.62,1.09,0.16,0.08,0.24,0.95,0.14,0.71,0.01,0.57,0.37,0.53,0.3",
        "isFuzzEnabled": true,
        "learningSteps": [[10, "m"], [1, "d"]],
        "relearningSteps": [[10, "m"]],
        "maximumInterval": 36500,
    })
}

#[test]
fn test_dispatch_writes_then_reads_a_row() {
    let db = db();

    let added = dispatch(
        &db,
        "add_algorithm",
        json!({ "title": "Default", "content": fsrs_content() }),
    )
    .expect("add_algorithm should succeed");
    let id = added["id"].as_str().expect("the added algorithm has an id").to_string();

    let read = dispatch(&db, "get_algorithm", json!({ "id": id })).expect("get_algorithm should succeed");
    assert_eq!(read, added);
    let all = dispatch(&db, "get_algorithms", Value::Null).expect("get_algorithms should succeed");
    assert_eq!(all, json!([added]));
}

#[test]
fn test_dispatch_returns_null_for_a_missing_row_and_a_unit_result() {
    let db = db();

    let missing = dispatch(&db, "get_deck", json!({ "id": "01900000-0000-7000-8000-000000000005" }))
        .expect("get_deck should succeed");
    assert_eq!(missing, Value::Null);
    let swept =
        dispatch(&db, "sweep_attachments", json!({ "createdBefore": 0 })).expect("sweep_attachments should succeed");
    assert_eq!(swept, Value::Null);
}

#[test]
fn test_dispatch_round_trips_attachment_bytes_as_base64() {
    let db = db();
    // A GIF header: the format sniffer reads magic bytes only.
    let gif = "R0lGODlhAQABAAAAACw=";

    let added = dispatch(&db, "add_attachment", json!({ "bytes": gif, "width": 1, "height": 1 }))
        .expect("add_attachment should succeed");
    assert_eq!(added["mime"], json!("image/gif"));
    let read = dispatch(&db, "get_attachment", json!({ "id": added["id"] })).expect("get_attachment should succeed");
    assert_eq!(read["bytes"], json!(gif));
    assert_eq!(read["id"], added["id"]);
}

#[test]
fn test_dispatch_rejects_an_unknown_command() {
    let err = dispatch(&db(), "drop_everything", Value::Null).expect_err("an unknown name should fail");

    assert_eq!(err.code, error_codes::HOST_UNKNOWN_COMMAND);
    assert_eq!(err.details.as_deref(), Some("drop_everything"));
}

#[test]
fn test_dispatch_rejects_a_malformed_argument_as_unknown() {
    let err = dispatch(&db(), "get_deck", json!({ "deckId": "x" })).expect_err("a missing `id` should fail");

    assert_eq!(err.code, error_codes::UNKNOWN);
}

#[test]
fn test_ai_profile_secrets_are_main_only_and_do_not_notify_sync() {
    let secrets = command("get_ai_profile_secrets").expect("get_ai_profile_secrets is listed");

    assert_eq!(secrets.exposure, Exposure::MainOnly);
    assert!(!secrets.notifies_sync);
    let main_only: Vec<_> = HOST_COMMANDS
        .iter()
        .filter(|command| command.exposure == Exposure::MainOnly)
        .map(|command| command.name)
        .collect();
    assert_eq!(main_only, ["get_ai_profile_secrets"]);
}

#[test]
fn test_command_names_are_unique() {
    let mut names: Vec<_> = HOST_COMMANDS.iter().map(|command| command.name).collect();
    names.sort_unstable();
    names.dedup();

    assert_eq!(names.len(), HOST_COMMANDS.len());
}

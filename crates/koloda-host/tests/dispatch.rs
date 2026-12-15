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
fn test_dispatch_stores_attachment_bytes_sent_as_base64() {
    let db = db();
    // A GIF header: the format sniffer reads magic bytes only.
    let gif = "R0lGODlhAQABAAAAACw=";

    let added = dispatch(&db, "add_attachment", json!({ "bytes": gif, "width": 1, "height": 1 }))
        .expect("add_attachment should succeed");
    assert_eq!(added["mime"], json!("image/gif"));
    let file =
        dispatch(&db, "get_attachment_file", json!({ "id": added["id"] })).expect("get_attachment_file should succeed");
    assert_eq!(file["mime"], json!("image/gif"));
    let path = file["path"].as_str().expect("a path");
    assert_eq!(
        std::fs::read(path).expect("the file reads"),
        b"GIF89a\x01\x00\x01\x00\x00\x00\x00,"
    );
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
fn test_ai_profile_secrets_and_card_files_are_main_only_and_do_not_notify_sync() {
    for name in [
        "get_ai_profile_secrets",
        "add_attachment",
        "add_attachment_file",
        "get_attachment_file",
    ] {
        let listed = command(name).expect("the command is listed");

        assert_eq!(listed.exposure, Exposure::MainOnly, "{name}");
        assert!(!listed.notifies_sync, "{name}");
    }
    let mut main_only: Vec<_> = HOST_COMMANDS
        .iter()
        .filter(|command| command.exposure == Exposure::MainOnly)
        .map(|command| command.name)
        .collect();
    main_only.sort_unstable();
    assert_eq!(
        main_only,
        [
            "add_attachment",
            "add_attachment_file",
            "get_ai_profile_secrets",
            "get_attachment_file"
        ]
    );
}

fn add_ogg(db: &Database, tag: &str) -> Value {
    let path = std::env::temp_dir().join(format!("koloda-dispatch-{tag}-{}.ogg", std::process::id()));
    let mut bytes = b"OggS\x00\x02\x00\x00".to_vec();
    bytes.resize(64, 1);
    std::fs::write(&path, &bytes).expect("the file is written");

    let added = dispatch(db, "add_attachment_file", json!({ "path": path.to_string_lossy() }));
    std::fs::remove_file(&path).expect("the file is removed");
    added.expect("the file is added")
}

#[test]
fn test_dispatch_adds_a_file_by_its_path() {
    let added = add_ogg(&db(), "adds");

    assert_eq!(
        (added["mime"].as_str(), added["size"].as_u64()),
        (Some("audio/ogg"), Some(64))
    );
}

#[test]
fn test_dispatch_reads_the_rows_of_the_ids_it_has_and_the_path_of_a_stored_file() {
    let db = db();
    let id = add_ogg(&db, "reads")["id"].clone();
    let missing = "0".repeat(64);

    let rows = dispatch(&db, "get_attachments", json!({ "ids": [id, missing] })).expect("the rows are read");
    let file = dispatch(&db, "get_attachment_file", json!({ "id": id })).expect("the file is read");
    let none = dispatch(&db, "get_attachment_file", json!({ "id": missing })).expect("a missing file is read");

    assert_eq!(
        rows.as_array()
            .map(|rows| rows.iter().map(|row| row["id"].clone()).collect::<Vec<_>>()),
        Some(vec![id.clone()])
    );
    assert_eq!(file["mime"], "audio/ogg");
    let path = file["path"].as_str().expect("the path is a string");
    assert_eq!(std::fs::read(path).map(|bytes| bytes.len()).ok(), Some(64));
    assert_eq!(none, Value::Null);
}

#[test]
fn test_dispatch_adds_images_alone_from_bytes() {
    let ogg = "T2dnUwACAAAAAAAA";

    let err = dispatch(&db(), "add_attachment", json!({ "bytes": ogg })).expect_err("audio bytes are refused");

    assert_eq!(err.code, error_codes::VALIDATION_ATTACHMENTS_FORMAT);
}

#[test]
fn test_command_names_are_unique() {
    let mut names: Vec<_> = HOST_COMMANDS.iter().map(|command| command.name).collect();
    names.sort_unstable();
    names.dedup();

    assert_eq!(names.len(), HOST_COMMANDS.len());
}

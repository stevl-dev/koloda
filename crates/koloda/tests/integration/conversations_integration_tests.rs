use koloda::domain::conversations::{Conversation, SetConversationInput};
use koloda::repo::conversations as repo;
use serde_json::json;

use crate::common::fixtures::add_conversation;
use crate::common::test_db;

fn set(
    db: &koloda::app::db::Database,
    id: &str,
    state: serde_json::Value,
) -> Result<Conversation, koloda::app::error::AppError> {
    repo::set_conversation(
        db,
        SetConversationInput {
            id: id.to_string(),
            state,
            title: None,
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
}

// WHY: the repo stamps `created_at` with the current time; raw rows let a test choose both stamps, so any order it
// asserts follows from them and never from the clock advancing between two writes.
fn insert_row(db: &koloda::app::db::Database, id: &str, created_at: i64, updated_at: Option<i64>) {
    db.with_conn(|conn| {
        conn.execute(
            "INSERT INTO conversations (id, state, created_at, updated_at) VALUES (?1, '{}', ?2, ?3)",
            rusqlite::params![id, created_at, updated_at],
        )?;
        Ok(())
    })
    .expect("raw insert should succeed");
}

#[test]
fn set_conversation_inserts_new_row_with_timestamps() {
    let db = test_db();
    let before = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("clock should be after unix epoch")
        .as_millis() as i64;

    let id = add_conversation(&db, "conv-1", json!({"messages": []}));

    let after = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("clock should be after unix epoch")
        .as_millis() as i64;

    let stored = repo::get_conversation(&db, &id)
        .expect("query should succeed")
        .expect("conversation should exist");

    assert_eq!(stored.id, "conv-1");
    assert_eq!(stored.state, json!({"messages": []}));
    assert!(
        stored.created_at >= before && stored.created_at <= after,
        "created_at should fall within [before, after] (handles backward NTP jumps)"
    );
    assert!(
        stored.updated_at.is_some(),
        "updated_at should be stamped on initial insert (sidebar sort key)"
    );
    let updated_at = stored.updated_at.unwrap();
    assert!(
        updated_at >= before && updated_at <= after,
        "updated_at should fall within [before, after] when omitted on insert"
    );
    assert!(stored.title.is_none(), "title should be NULL on initial insert");
}

#[test]
fn set_conversation_upserts_existing_row_and_advances_updated_at() {
    let db = test_db();
    let id = "conv-upsert";
    let initial_updated_at = 1_700_000_000_000_i64;
    insert_row(&db, id, initial_updated_at, Some(initial_updated_at));

    let updated = repo::set_conversation(
        &db,
        SetConversationInput {
            id: id.to_string(),
            state: json!({"version": 2}),
            title: None,
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("upsert should succeed");

    assert_eq!(updated.id, id);
    assert_eq!(updated.state, json!({"version": 2}));
    assert!(updated.updated_at.is_some(), "updated_at should be set after upsert");
    assert!(
        updated.updated_at.unwrap() > initial_updated_at,
        "updated_at should advance past the original insert stamp"
    );
}

#[test]
fn set_conversation_preserves_created_at_on_update() {
    let db = test_db();
    let id = "conv-preserve";
    let original_created_at = 1_700_000_000_000_i64;
    insert_row(&db, id, original_created_at, Some(original_created_at));

    let updated = set(&db, id, json!({"v": 2})).expect("upsert should succeed");

    assert_eq!(
        updated.created_at, original_created_at,
        "created_at should be preserved across upsert"
    );
    assert!(
        updated.updated_at.unwrap() > original_created_at,
        "updated_at should advance past created_at"
    );
}

#[test]
fn set_conversation_with_explicit_updated_at_preserves_timestamp() {
    let db = test_db();
    let id = "conv-explicit-updated";

    // An arbitrary historical timestamp that the caller wants to keep —
    // including on the *first* insert (sidebar order on first message save).
    let provided = 1_700_000_000_123_i64;

    let stored = repo::set_conversation(
        &db,
        SetConversationInput {
            id: id.to_string(),
            state: json!({"v": 1}),
            title: None,
            updated_at: Some(provided),
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("insert with explicit updated_at should succeed");

    assert_eq!(
        stored.updated_at,
        Some(provided),
        "explicit updated_at should be persisted as-is on insert"
    );

    // A follow-up save without an updated_at should still bump it via the
    // server-side fallback.
    let _ = set(&db, id, json!({"v": 2})).expect("follow-up upsert should succeed");

    let after = repo::get_conversation(&db, id)
        .expect("query should succeed")
        .expect("conversation should exist");
    assert!(
        after.updated_at.unwrap() > provided,
        "missing updated_at should fall back to the current time"
    );
}

#[test]
fn set_conversation_insert_with_explicit_updated_at_sorts_to_top() {
    let db = test_db();

    // Older conversations stamped earlier.
    let _ = repo::set_conversation(
        &db,
        SetConversationInput {
            id: "older".to_string(),
            state: json!({}),
            title: None,
            updated_at: Some(1_700_000_000_000),
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("older insert should succeed");

    // First message save for a brand-new conversation: pass the run-start
    // stamp so the row appears at the top immediately (not after a later upsert).
    let newer_stamp = 1_700_000_100_000_i64;
    let _ = repo::set_conversation(
        &db,
        SetConversationInput {
            id: "brand-new".to_string(),
            state: json!({"messages": ["hi"]}),
            title: Some("hi".to_string()),
            updated_at: Some(newer_stamp),
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("brand-new insert should succeed");

    let result = repo::get_conversations(&db).expect("query should succeed");
    assert_eq!(result.len(), 2);
    assert_eq!(
        result[0].id, "brand-new",
        "first insert with explicit updated_at must sort ahead of older rows"
    );
    assert_eq!(result[0].updated_at, Some(newer_stamp));
    assert_eq!(result[1].id, "older");
}

#[test]
fn set_conversation_persists_complex_state_payload() {
    let db = test_db();
    let state = json!({
        "messages": [
            {"role": "user", "content": "Hello"},
            {"role": "assistant", "content": "Hi there"},
        ],
        "metadata": {"model": "test", "tokens": 42, "draft": null},
        "tags": ["a", "b", "c"],
    });

    let stored = set(&db, "conv-complex", state.clone()).expect("set should succeed");

    assert_eq!(stored.state, state);

    let fetched = repo::get_conversation(&db, "conv-complex")
        .expect("query should succeed")
        .expect("conversation should exist");
    assert_eq!(fetched.state, state);
}

#[test]
fn set_conversation_accepts_null_state_payload() {
    let db = test_db();
    let stored = set(&db, "conv-null", serde_json::Value::Null).expect("null state should be accepted");

    assert_eq!(stored.state, serde_json::Value::Null);
}

#[test]
fn set_conversation_persists_explicit_title() {
    let db = test_db();
    let stored = repo::set_conversation(
        &db,
        SetConversationInput {
            id: "conv-titled".to_string(),
            state: json!({"messages": []}),
            title: Some("My conversation".to_string()),
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("set should succeed");

    assert_eq!(stored.title.as_deref(), Some("My conversation"));

    let loaded = repo::get_conversation(&db, "conv-titled")
        .expect("query should succeed")
        .expect("conversation should exist");
    assert_eq!(loaded.title.as_deref(), Some("My conversation"));
}

#[test]
fn set_conversation_omitted_title_stores_null() {
    let db = test_db();
    let stored = set(&db, "conv-no-title", json!({"messages": []})).expect("set should succeed");
    assert!(stored.title.is_none(), "omitted title should store NULL");
}

#[test]
fn set_conversation_upsert_replaces_title() {
    let db = test_db();
    let id = "conv-rename";

    repo::set_conversation(
        &db,
        SetConversationInput {
            id: id.to_string(),
            state: json!({"v": 1}),
            title: Some("Old title".to_string()),
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("initial insert should succeed");

    let updated = repo::set_conversation(
        &db,
        SetConversationInput {
            id: id.to_string(),
            state: json!({"v": 2}),
            title: Some("New title".to_string()),
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("upsert should succeed");

    assert_eq!(updated.title.as_deref(), Some("New title"));
}

#[test]
fn set_conversation_upsert_can_clear_title_with_null() {
    let db = test_db();
    let id = "conv-clear";

    repo::set_conversation(
        &db,
        SetConversationInput {
            id: id.to_string(),
            state: json!({}),
            title: Some("Has title".to_string()),
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("initial insert should succeed");

    let updated = repo::set_conversation(
        &db,
        SetConversationInput {
            id: id.to_string(),
            state: json!({}),
            title: None,
            updated_at: None,
            has_turns: false,
            is_unread: false,
        },
    )
    .expect("upsert should succeed");

    assert!(
        updated.title.is_none(),
        "title should be cleared when explicitly set to None"
    );
}

#[test]
fn delete_conversation_removes_row() {
    let db = test_db();
    let id = add_conversation(&db, "conv-del", json!({"x": 1}));

    let before = repo::get_conversation(&db, &id)
        .expect("query should succeed")
        .expect("conversation should exist before delete");
    assert_eq!(before.id, id);

    repo::delete_conversation(&db, &id).expect("delete should succeed");

    let after = repo::get_conversation(&db, &id).expect("query should succeed");
    assert!(after.is_none(), "conversation should be gone after delete");

    let all = repo::get_conversations(&db).expect("query should succeed");
    assert!(all.is_empty(), "table should be empty after delete");
}

#[test]
fn delete_conversation_is_noop_for_missing_id() {
    let db = test_db();
    add_conversation(&db, "conv-keep", json!({}));

    let result = repo::delete_conversation(&db, "does-not-exist");
    assert!(result.is_ok(), "deleting a missing id should not error");

    let all = repo::get_conversations(&db).expect("query should succeed");
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].id, "conv-keep");
}

#[test]
fn delete_conversation_only_removes_targeted_row() {
    let db = test_db();
    add_conversation(&db, "conv-1", json!({}));
    add_conversation(&db, "conv-2", json!({}));
    add_conversation(&db, "conv-3", json!({}));

    repo::delete_conversation(&db, "conv-2").expect("delete should succeed");

    let ids: Vec<String> = repo::get_conversations(&db)
        .expect("query should succeed")
        .into_iter()
        .map(|c| c.id)
        .collect();

    assert_eq!(ids.len(), 2);
    assert!(ids.contains(&"conv-1".to_string()));
    assert!(ids.contains(&"conv-3".to_string()));
    assert!(!ids.contains(&"conv-2".to_string()));
}

#[test]
fn unconditional_upsert_recreates_row_after_delete() {
    let db = test_db();
    let id = "conv-upsert-after-delete";
    let state = json!({
        "id": id,
        "createdAt": 1_700_000_000_000_i64,
        "messages": [{
            "id": "msg-1",
            "role": "user",
            "parts": [{ "type": "text", "text": "hello" }]
        }],
        "runs": {},
        "activeRunId": null,
        "mode": "chat",
        "deckId": null,
    });

    set(&db, id, state.clone()).expect("initial set should succeed");
    repo::delete_conversation(&db, id).expect("delete should succeed");
    assert!(
        repo::get_conversation(&db, id).expect("query should succeed").is_none(),
        "row should be gone after delete"
    );

    // WHY: SQLite repos use unconditional on-conflict upsert.
    // A save that passed an in-memory existence check can recreate the row
    // after delete unless the persistence coordinator tombstones/awaits first.
    set(&db, id, state).expect("upsert after delete should succeed");
    assert!(
        repo::get_conversation(&db, id).expect("query should succeed").is_some(),
        "unconditional upsert recreates the row"
    );
}

#[test]
fn set_conversation_stores_the_summary_it_is_given_and_replaces_it_on_upsert() {
    let db = test_db();
    let save = |has_turns: bool, is_unread: bool| {
        repo::set_conversation(
            &db,
            SetConversationInput {
                id: "conv-summary".to_string(),
                // WHY: the state says neither, so stored values can only have come from the input.
                state: json!({}),
                title: None,
                updated_at: None,
                has_turns,
                is_unread,
            },
        )
        .expect("set should succeed");
        db.with_conn(|conn| {
            Ok(conn.query_row(
                "SELECT has_turns, is_unread FROM conversations WHERE id = 'conv-summary'",
                [],
                |row| Ok((row.get::<_, bool>(0)?, row.get::<_, bool>(1)?)),
            )?)
        })
        .expect("summary should read")
    };

    assert_eq!(save(true, false), (true, false), "insert stores the given summary");
    assert_eq!(save(false, true), (false, true), "upsert replaces it");
}

#[test]
fn get_conversations_reads_only_the_covering_list_index() {
    let db = test_db();
    let plan: Vec<String> = db
        .with_conn(|conn| {
            let mut stmt = conn.prepare(&format!("EXPLAIN QUERY PLAN {}", repo::LIST_CONVERSATIONS_SQL))?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(3))?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
        .expect("plan should read");

    assert_eq!(
        plan,
        vec!["SCAN conversations USING COVERING INDEX conversations_list_idx".to_string()]
    );
}

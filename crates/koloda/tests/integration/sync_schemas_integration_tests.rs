//! Writes sealed at the schema the space writes each kind at, and groups held until it writes them
//! (`crates/koloda-sync-proto/PROTOCOL.md` §Schema versions).

use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};

use koloda::app::db::Database;
use koloda::repo::decks::get_deck;
use koloda::repo::entries::get_entry;
use koloda::repo::sync::backfill::{backfill_batch, Backfill};
use koloda::repo::sync::outbox::{held_counts, note_write_schemas, push_batch, push_lost, settle_push};
use koloda::repo::sync::SpaceRole;
use koloda_sync_proto::envelope::{Envelope, Header};
use koloda_sync_proto::payload::{DeckDescription, DeckParent, EntryTags, Payload};
use koloda_sync_proto::registry::{Group, Kind, FIRST_SCHEMA};
use koloda_sync_proto::transport::{HeldReason, Outcome, PushOutcome};
use uuid::Uuid;

use crate::common::fixtures::{add_algorithm, add_deck, add_entry, add_template};
use crate::common::sync::{
    apply, copy_of, count, enroll_as, hot_page, outbox, register, replica, sealed, stamp, starter, FakeSpace,
};
use crate::common::test_db;

const ABSENT_DECK: &str = "01920000-0000-7000-8000-0000000000ff";

fn now_ms() -> u64 {
    u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock is past the epoch")
            .as_millis(),
    )
    .expect("milliseconds fit")
}

fn decks_at(schema: u32) -> BTreeMap<String, u32> {
    BTreeMap::from([(Kind::Decks.as_wire().to_string(), schema)])
}

fn store_parent(db: &Database, deck: &str, parent: &str) {
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE decks SET parent_id = ?2 WHERE id = ?1",
            rusqlite::params![deck, parent],
        )?;
        Ok(())
    })
    .expect("the parent is stored");
}

fn stored_parent(db: &Database, deck: &str) -> Option<String> {
    db.with_conn(|conn| Ok(conn.query_row("SELECT parent_id FROM decks WHERE id = ?1", [deck], |row| row.get(0))?))
        .expect("the parent reads")
}

/// `(reason, envelope)` of each held write, in seq order.
fn held(db: &Database) -> Vec<(String, Envelope)> {
    db.with_conn(|conn| {
        let rows = conn
            .prepare("SELECT reason, envelope FROM sync_held ORDER BY sender_seq")?
            .query_map([], |row| Ok((row.get(0)?, row.get::<_, Vec<u8>>(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .expect("held rows read")
    .into_iter()
    .map(|(reason, bytes)| (reason, Envelope::decode(&bytes).expect("a held envelope decodes")))
    .collect()
}

/// A creator whose deck `child` was stored under `parent` before it enrolled, backfilled and not yet pushed.
fn backfilled_subdeck() -> (Database, String, String) {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let parent = add_deck(&db, &algorithm, &template, "Languages");
    let child = add_deck(&db, &algorithm, &template, "Spanish");
    store_parent(&db, &child, &parent);
    enroll_as(&db, SpaceRole::Creator);
    while backfill_batch(&db, 100, usize::MAX).expect("backfill batch runs") == Backfill::Pending {}
    (db, parent, child)
}

#[test]
fn a_deck_parent_waits_until_its_space_writes_schema_2() {
    let (db, _, child) = backfilled_subdeck();

    let entries = outbox(&db);
    assert!(
        entries
            .iter()
            .all(|entry| entry.envelope.header.group != Some(Group::Parent)),
        "no parent goes out at schema 1"
    );
    let deck_schemas: Vec<u32> = entries
        .iter()
        .filter(|entry| entry.envelope.header.kind == Kind::Decks)
        .map(|entry| entry.envelope.header.schema)
        .collect();
    assert_eq!(
        deck_schemas,
        vec![FIRST_SCHEMA; 6],
        "every other deck write is sealed at schema 1"
    );

    let waiting = held(&db);
    assert_eq!(waiting.len(), 1);
    assert_eq!(held_counts(&db).expect("the holds count").for_space, 1);
    let (reason, envelope) = &waiting[0];
    assert_eq!(reason, "space_schema");
    assert_eq!(
        (
            envelope.header.id.as_str(),
            envelope.header.group,
            envelope.header.schema
        ),
        (child.as_str(), Some(Group::Parent), Kind::Decks.spec().schema)
    );
    let create = entries
        .iter()
        .find(|entry| entry.envelope.header.id == child && entry.envelope.header.group == Some(Group::Create))
        .expect("the child's create is pending");
    assert_eq!(
        (envelope.header.stamp, envelope.header.commit_id),
        (create.envelope.header.stamp, create.envelope.header.commit_id),
        "the parent keeps its commit's stamp"
    );
}

#[test]
fn a_backfilled_description_waits_for_schema_3_and_then_goes_out() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    db.with_conn(|conn| {
        conn.execute("UPDATE decks SET description = 'By the author' WHERE id = ?1", [&deck])?;
        Ok(())
    })
    .expect("the description is stored");
    enroll_as(&db, SpaceRole::Creator);
    while backfill_batch(&db, 100, usize::MAX).expect("backfill batch runs") == Backfill::Pending {}

    note_write_schemas(&db, &decks_at(2)).expect("the schemas are noted");
    let waiting: Vec<_> = held(&db).iter().map(|(_, envelope)| envelope.header.group).collect();
    assert_eq!(waiting, [Some(Group::Description)], "schema 2 has no description");

    note_write_schemas(&db, &decks_at(3)).expect("the raise is noted");

    assert!(held(&db).is_empty());
    let released = outbox(&db)
        .into_iter()
        .find(|entry| entry.envelope.header.group == Some(Group::Description))
        .expect("the description is pending");
    assert_eq!(
        released.payload,
        Payload::DeckDescription(DeckDescription {
            description: Some("By the author".to_string()),
            updated_at: None,
        })
    );
}

#[test]
fn a_raise_releases_a_waiting_parent_after_its_commit_and_reseals_what_is_pending() {
    let (db, parent, child) = backfilled_subdeck();
    let waiting = held(&db).remove(0).1;
    let before = outbox(&db);

    let released = note_write_schemas(&db, &decks_at(2)).expect("the schemas are noted");

    assert_eq!(released, 1);
    assert_eq!(count(&db, "SELECT COUNT(*) FROM sync_held"), 0);
    let after = outbox(&db);
    assert_eq!(after.len(), before.len() + 1);
    let at = after
        .iter()
        .position(|entry| entry.envelope.header.group == Some(Group::Parent))
        .expect("the parent is pending");
    let commit = waiting.header.commit_id;
    let last_of_commit = after
        .iter()
        .rposition(|entry| {
            entry.envelope.header.commit_id == commit && entry.envelope.header.group != Some(Group::Parent)
        })
        .expect("the child's create is pending");
    assert_eq!(
        at,
        last_of_commit + 1,
        "the parent goes right after the rest of its commit"
    );
    let released_parent = &after[at];
    let others: Vec<_> = after
        .iter()
        .filter(|entry| entry.envelope.header.group != Some(Group::Parent))
        .collect();
    for (old, new) in before.iter().zip(others) {
        let expected = if old.envelope.header.kind == Kind::Decks {
            2
        } else {
            old.envelope.header.schema
        };
        assert_eq!(
            new.envelope.header.schema, expected,
            "a pending deck write is sealed at schema 2"
        );
        assert_eq!(
            (new.envelope.header.stamp, &new.payload),
            (old.envelope.header.stamp, &old.payload),
            "and keeps its stamp and payload"
        );
    }
    assert_eq!(
        released_parent.envelope.header,
        Header {
            schema: 2,
            ..waiting.header
        },
        "the released parent keeps its header, at the schema the space now writes"
    );
    assert_eq!(
        released_parent.payload,
        Payload::DeckParent(DeckParent {
            parent_id: Some(parent),
            updated_at: None,
        })
    );
    let stored = register(&db, "decks", &child, "parent").expect("the parent register is kept");
    assert_eq!(
        stored.sender_seq, released_parent.sender_seq,
        "the register follows its new seq"
    );

    assert_eq!(
        note_write_schemas(&db, &decks_at(2)).expect("the same schemas are noted"),
        0,
        "noting the same schemas moves nothing"
    );
    assert_eq!(outbox(&db).len(), after.len());
}

#[test]
fn a_write_the_space_held_for_schema_goes_out_again_at_the_raised_schema() {
    let db = replica();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    add_deck(&db, &algorithm, &template, "Spanish");
    let batch = push_batch(&db, 1000, usize::MAX).expect("a batch is picked");
    let outcomes: Vec<PushOutcome> = batch
        .items
        .iter()
        .map(|item| {
            let kind = Envelope::decode(&item.envelope)
                .expect("the envelope decodes")
                .header
                .kind;
            PushOutcome {
                sender_seq: item.sender_seq,
                outcome: if kind == Kind::Decks {
                    Outcome::Held {
                        reason: HeldReason::Schema,
                    }
                } else {
                    Outcome::Applied
                },
                replayed: false,
                missing_attachments: Vec::new(),
            }
        })
        .collect();
    settle_push(&db, &batch, &outcomes, &starter()).expect("the reply settles");
    let was_held = held(&db);
    assert_eq!(was_held.len(), 3, "the deck's create and pointers are held");

    let released = note_write_schemas(&db, &decks_at(2)).expect("the schemas are noted");

    assert_eq!(released, 3);
    let entries = outbox(&db);
    assert_eq!(entries.len(), 3);
    for (entry, (_, envelope)) in entries.iter().zip(&was_held) {
        assert_eq!(entry.envelope.header.schema, 2);
        assert!(
            entry.sender_seq > i64::try_from(batch.items.len()).expect("fits"),
            "a released write takes a new seq"
        );
        assert_eq!(
            (
                entry.envelope.header.stamp,
                entry.envelope.header.commit_id,
                entry.envelope.payload.clone()
            ),
            (
                envelope.header.stamp,
                envelope.header.commit_id,
                envelope.payload.clone()
            ),
            "and keeps its stamp, commit, and payload bytes"
        );
    }
}

#[test]
fn a_write_held_for_schema_after_the_raise_was_noted_goes_out_at_the_next_record() {
    let db = replica();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    FakeSpace::default().push(&db);
    add_deck(&db, &algorithm, &template, "Spanish");
    let lost = push_batch(&db, 1000, usize::MAX).expect("a batch is picked");
    push_lost(&db, &lost).expect("the reply is lost");
    assert_eq!(
        note_write_schemas(&db, &decks_at(2)).expect("the raise is noted"),
        0,
        "rows in flight keep their bytes"
    );
    let hold_all = |seqs: Vec<u64>| -> Vec<PushOutcome> {
        seqs.into_iter()
            .map(|sender_seq| PushOutcome {
                sender_seq,
                outcome: Outcome::Held {
                    reason: HeldReason::Schema,
                },
                replayed: false,
                missing_attachments: Vec::new(),
            })
            .collect()
    };
    let batch = push_batch(&db, 1000, usize::MAX).expect("the rows go out again");
    let outcomes = hold_all(batch.items.iter().map(|item| item.sender_seq).collect());
    settle_push(&db, &batch, &outcomes, &starter()).expect("the reply settles");

    let released = note_write_schemas(&db, &decks_at(2)).expect("the same schemas are noted");

    assert_eq!(released, 3, "the deck's create and pointers");
    assert!(outbox(&db).iter().all(|row| row.envelope.header.schema == 2));

    let batch = push_batch(&db, 1000, usize::MAX).expect("the released rows go out");
    let outcomes = hold_all(batch.items.iter().map(|item| item.sender_seq).collect());
    settle_push(&db, &batch, &outcomes, &starter()).expect("the reply settles");
    assert_eq!(
        note_write_schemas(&db, &decks_at(2)).expect("the same schemas are noted"),
        0,
        "a hold at the current schema is not released again"
    );
}

#[test]
fn a_space_schema_above_this_apps_seals_at_this_apps() {
    let db = replica();
    note_write_schemas(&db, &decks_at(Kind::Decks.spec().schema + 1)).expect("the schemas are noted");
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    add_deck(&db, &algorithm, &template, "Spanish");

    let deck_schemas: Vec<u32> = outbox(&db)
        .iter()
        .filter(|entry| entry.envelope.header.kind == Kind::Decks)
        .map(|entry| entry.envelope.header.schema)
        .collect();
    assert_eq!(deck_schemas, vec![Kind::Decks.spec().schema; 3]);
}

#[test]
fn a_remote_parent_is_stored_as_it_came_and_read_resolved() {
    let db = replica();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let remote = Uuid::now_v7();
    let parent = Payload::DeckParent(DeckParent {
        parent_id: Some(ABSENT_DECK.to_string()),
        updated_at: Some(1_727_000_000_500),
    });

    apply(
        &db,
        &hot_page(remote, vec![sealed(&deck, None, stamp(remote, now_ms()), &parent)], 1),
    )
    .expect("the page applies");

    assert_eq!(stored_parent(&db, &deck).as_deref(), Some(ABSENT_DECK));
    let read = get_deck(&db, &deck).expect("the deck reads").expect("the deck exists");
    assert_eq!(read.parent_id, None, "a parent this device lacks reads as none");
    assert_eq!(read.updated_at, Some(1_727_000_000_500));
}

#[test]
fn add_remints_a_known_parent_in_the_decks_under_it() {
    let creator = test_db();
    let algorithm = add_algorithm(&creator, "FSRS");
    let template = add_template(&creator, "Basic");
    let parent = add_deck(&creator, &algorithm, &template, "Languages");
    let child = add_deck(&creator, &algorithm, &template, "Spanish");
    store_parent(&creator, &child, &parent);
    let copy = copy_of(&creator);
    let mut space = FakeSpace::default();
    enroll_as(&creator, SpaceRole::Creator);
    space.drain_backfill(&creator, 100);

    space.join_by_add(&copy);

    let title_of = |id: &str| get_deck(&copy, id).expect("the deck reads").map(|deck| deck.title);
    let ids: Vec<String> = copy
        .with_conn(|conn| {
            let ids = conn
                .prepare("SELECT id FROM decks ORDER BY title")?
                .query_map([], |row| row.get(0))?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(ids)
        })
        .expect("the decks read");
    let [new_parent, new_child] = <[String; 2]>::try_from(ids).expect("the copy keeps both decks");
    assert_ne!(new_parent, parent, "the known parent is reminted");
    assert_eq!(title_of(&new_parent).as_deref(), Some("Languages"));
    assert_eq!(
        stored_parent(&copy, &new_child).as_deref(),
        Some(new_parent.as_str()),
        "the child names its parent's new id"
    );
}

fn entries_at(schema: u32) -> BTreeMap<String, u32> {
    BTreeMap::from([(Kind::Entries.as_wire().to_string(), schema)])
}

fn tags_payload(tags: &str) -> Payload {
    Payload::EntryTags(EntryTags { tags: tags.to_string() })
}

#[test]
fn an_entrys_tags_wait_for_entries_schema_2_while_its_create_goes_out() {
    let db = test_db();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let tags = r#"["spanish::verbs","irregular"]"#;
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE entries SET tags = ?2 WHERE id = ?1",
            rusqlite::params![entry, tags],
        )?;
        Ok(())
    })
    .expect("the tags are stored");
    enroll_as(&db, SpaceRole::Creator);
    while backfill_batch(&db, 100, usize::MAX).expect("backfill batch runs") == Backfill::Pending {}

    let create = outbox(&db)
        .into_iter()
        .find(|entry_row| {
            entry_row.envelope.header.id == entry && entry_row.envelope.header.group == Some(Group::Create)
        })
        .expect("the entry's create is pending");
    assert_eq!(
        create.envelope.header.schema, FIRST_SCHEMA,
        "the create goes out at schema 1"
    );
    let waiting = held(&db);
    assert_eq!(waiting.len(), 1);
    let (reason, envelope) = &waiting[0];
    assert_eq!(reason, "space_schema");
    assert_eq!(
        (
            envelope.header.id.as_str(),
            envelope.header.group,
            envelope.header.schema
        ),
        (entry.as_str(), Some(Group::Tags), 2)
    );
    assert_eq!(
        envelope.header.commit_id, create.envelope.header.commit_id,
        "the tags belong to the create's commit"
    );

    assert_eq!(
        note_write_schemas(&db, &entries_at(2)).expect("the schemas are noted"),
        1
    );
    let released = outbox(&db)
        .into_iter()
        .find(|entry_row| entry_row.envelope.header.group == Some(Group::Tags))
        .expect("the tags are pending");
    assert_eq!(
        released.payload,
        tags_payload(tags),
        "the tags travel as the stored JSON text"
    );
}

#[test]
fn remote_tags_replace_an_entrys_tags_by_stamp_and_leave_its_update_time() {
    let db = replica();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let remote = Uuid::now_v7();
    let later = sealed(
        &entry,
        Some(&deck),
        stamp(remote, now_ms() + 2),
        &tags_payload(r#"["later"]"#),
    );
    let earlier = sealed(
        &entry,
        Some(&deck),
        stamp(remote, now_ms() + 1),
        &tags_payload(r#"["earlier","b"]"#),
    );

    apply(&db, &hot_page(remote, vec![later, earlier], 2)).expect("the page applies");

    let stored = get_entry(&db, &entry)
        .expect("the entry reads")
        .expect("the entry exists");
    assert_eq!(
        stored.tags,
        vec!["later".to_string()],
        "the later stamp wins the whole list"
    );
    assert_eq!(stored.updated_at, None, "a tag change is not an edit");
}

/// A pending write, as `(row id, parent, payload)`.
type Write = (String, Option<String>, Payload);

/// The pending `entries.tags` writes, and their commits.
fn pending_tags(db: &Database) -> (Vec<Write>, Vec<[u8; 16]>) {
    outbox(db)
        .into_iter()
        .filter(|row| row.envelope.header.group == Some(Group::Tags))
        .map(|row| {
            let header = row.envelope.header;
            ((header.id, header.parent, row.payload), header.commit_id)
        })
        .unzip()
}

#[test]
fn a_tag_change_writes_one_tags_group_per_changed_entry_in_one_commit() {
    let db = test_db();
    enroll_as(&db, SpaceRole::Creator);
    while backfill_batch(&db, 100, usize::MAX).expect("backfill batch runs") == Backfill::Pending {}
    note_write_schemas(&db, &entries_at(2)).expect("the schemas are noted");
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let tagged = add_entry(&db, &deck, &template, "hola");
    let untagged = add_entry(&db, &deck, &template, "adiós");
    let before = pending_tags(&db).0.len();

    koloda::repo::entries::update_entries_tags(
        &db,
        koloda::domain::entries::UpdateEntriesTagsData {
            ids: vec![tagged.clone(), untagged.clone()],
            add: vec!["verbs".to_string()],
            remove: vec![],
        },
    )
    .expect("the tags are added");
    koloda::repo::entries::update_entries_tags(
        &db,
        koloda::domain::entries::UpdateEntriesTagsData {
            ids: vec![tagged.clone(), untagged.clone()],
            add: vec!["Verbs".to_string()],
            remove: vec![],
        },
    )
    .expect("the tags are added again");

    let (writes, commits) = pending_tags(&db);
    assert_eq!(before, 0, "an entry added without tags writes no tags group");
    assert_eq!(
        writes,
        vec![
            (tagged, Some(deck.clone()), tags_payload(r#"["verbs"]"#)),
            (untagged, Some(deck), tags_payload(r#"["verbs"]"#)),
        ],
        "each changed entry writes its tags once, under its deck; the unchanging second call writes nothing"
    );
    assert_eq!(commits[0], commits[1], "one change is one commit");
}

#[test]
fn an_edit_that_changes_only_tags_writes_only_the_tags_group() {
    let db = test_db();
    enroll_as(&db, SpaceRole::Creator);
    while backfill_batch(&db, 100, usize::MAX).expect("backfill batch runs") == Backfill::Pending {}
    note_write_schemas(&db, &entries_at(2)).expect("the schemas are noted");
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let stored = get_entry(&db, &entry)
        .expect("the entry reads")
        .expect("the entry exists");
    let groups_before = outbox(&db).len();

    koloda::repo::entries::update_entry(
        &db,
        koloda::domain::entries::UpdateEntryData {
            id: entry.clone(),
            values: koloda::domain::entries::UpdateEntryValues {
                content: stored.content.clone(),
                tags: Some(vec!["greetings".to_string()]),
            },
        },
    )
    .expect("the entry is saved");

    let written: Vec<Option<Group>> = outbox(&db)[groups_before..]
        .iter()
        .map(|row| row.envelope.header.group)
        .collect();
    assert_eq!(written, vec![Some(Group::Tags)]);
    let saved = get_entry(&db, &entry)
        .expect("the entry reads")
        .expect("the entry exists");
    assert_eq!(saved.tags, vec!["greetings".to_string()]);
    assert_eq!(saved.updated_at, None, "a tag change is not an edit");
}

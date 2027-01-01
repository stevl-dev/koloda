//! Heal after a server restore: the scan that re-pushes every write above its sender's cutoff
//! (`crates/koloda-sync-proto/PROTOCOL.md` §Server restore). A test pushes into a fake space, picks the cutoffs a
//! restore would report, and drains the scan.

use std::collections::BTreeMap;

use koloda::app::db::Database;
use koloda::domain::cards::UpdateCardProgress;
use koloda::domain::decks::{UpdateDeckData, UpdateDeckValues};
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::settings::SettingsName;
use koloda::repo::decks::{get_deck, update_deck};
use koloda::repo::lessons::submit_lesson_result;
use koloda::repo::settings;
use koloda::repo::sync::apply::finish_bootstrap;
use koloda::repo::sync::heal::{begin_heal, heal_batch, Heal, SCAN_ROWS};
use koloda::repo::sync::outbox::{note_write_schemas, push_batch, push_lost, release_held, settle_push};
use koloda::repo::sync::rebase::{begin_rebase, finish_rebase};
use koloda::repo::sync::restamp::restamp_local_cohorts;
use koloda::repo::sync::switch::switch_device;
use koloda_sync_proto::envelope::{digest, Envelope};
use koloda_sync_proto::payload::{
    CardSuspended, DeckParent, Delete, DocumentCreate, EntryCreate, EntryTags, InitialProductTs, Payload,
};
use koloda_sync_proto::registry::{Group, Kind, Op};
use koloda_sync_proto::transport::{HeldReason, Outcome, PushOutcome};
use serde_json::json;
use uuid::Uuid;

use crate::common::fixtures::{
    add_algorithm, add_card, add_deck, add_entry, add_template, card_entry_id, delete_card_entry, edit_card_entry,
    entry_card_ids,
};
use crate::common::sync::{
    apply, count, device, enroll, hot_page, origin, outbox, register, replica, sealed, stamp, starter, FakeSpace,
    OutboxEntry,
};
use crate::common::{card_content, learning_settings, simple_template_content, test_db};

/// Past every stamp a test's own writes take.
const NEW_MS: u64 = 1_900_000_000_000;

const RESTORED: Uuid = Uuid::from_u128(0x0192_0000_0000_7000_8000_0000_0000_4e57);

/// Begins a heal from a server that consumed this file's own writes up to its cutoff.
fn heal(db: &Database, cutoffs: &[(Uuid, u64)]) {
    let own = device(db);
    let last_sender_seq = cutoffs.iter().find(|(sender, _)| *sender == own).map_or(0, |own| own.1);
    begin_heal(db, RESTORED, 1 << 40, 1 << 40, cutoffs, last_sender_seq).expect("heal begins");
}

/// Runs the scan to its end in batches of `max_envelopes`, and returns how many batches it took.
fn drain(db: &Database, max_envelopes: usize) -> usize {
    let mut batches = 1;
    while heal_batch(db, max_envelopes, usize::MAX).expect("heal batch runs") == Heal::Pending {
        batches += 1;
    }
    batches
}

fn seq_of(db: &Database, kind: &str, id: &str, group: &str) -> u64 {
    let seq = match group {
        "create" | "row" => origin(db, kind, id, group).expect("origin exists").sender_seq,
        _ => register(db, kind, id, group).expect("register exists").sender_seq,
    };
    u64::try_from(seq).expect("seq is non-negative")
}

fn targets(rows: &[OutboxEntry]) -> Vec<(Kind, String, Option<Group>, Op)> {
    rows.iter()
        .map(|row| {
            let header = &row.envelope.header;
            (header.kind, header.id.clone(), header.group, header.op)
        })
        .collect()
}

fn position(rows: &[OutboxEntry], kind: Kind, id: &str, group: Option<Group>) -> usize {
    rows.iter()
        .position(|row| {
            let header = &row.envelope.header;
            header.kind == kind && header.id == id && header.group == group
        })
        .expect("the write is in the outbox")
}

fn edit(db: &Database, card: &str, front: &str) {
    edit_card_entry(db, card, card_content(front, "answer"));
}

fn point_deck_at(db: &Database, id: &str, algorithm: &str) {
    let deck = get_deck(db, id).expect("deck reads").expect("deck exists");
    let values = UpdateDeckValues {
        title: deck.title,
        algorithm_id: algorithm.to_string(),
        template_id: deck.template_id,
        notes: deck.notes,
        description: deck.description,
        parent_id: None,
    };
    update_deck(
        db,
        UpdateDeckData {
            id: id.to_string(),
            values,
        },
    )
    .expect("deck updates");
}

fn grade(db: &Database, card: &str) {
    submit_lesson_result(
        db,
        LessonResultData {
            card: UpdateCardProgress {
                id: card.to_string(),
                state: 2,
                due_at: 1_900_000_000_000,
                stability: 5.5,
                stability_fast: 0.0,
                difficulty: 4.25,
                scheduled_days: 9.0,
                learning_steps: 0,
                reps: 1,
                lapses: 0,
                last_reviewed_at: Some(1_800_000_000_000),
            },
            review: InsertReviewData {
                card_id: card.to_string(),
                rating: 3,
                state: 2,
                due_at: 1_900_000_000_000,
                last_reviewed_at: None,
                reviewed_at: 1_900_000_000_000,
                stability: 5.5,
                stability_fast: 0.0,
                difficulty: 4.25,
                scheduled_days: 9.0,
                learning_steps: 0,
                time: 12,
                is_ignored: false,
            },
        },
    )
    .expect("grade submits");
}

fn note_schema(db: &Database, kind: Kind, schema: u32) {
    note_write_schemas(db, &BTreeMap::from([(kind.as_wire().to_string(), schema)])).expect("the schemas are noted");
}

#[test]
fn only_writes_above_their_senders_cutoff_go_out_again() {
    let db = replica();
    let own = device(&db);
    let mut space = FakeSpace::default();
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    space.push(&db);
    let remote = Uuid::now_v7();
    let (kept, lost) = (Uuid::now_v7().to_string(), Uuid::now_v7().to_string());
    let remote_template = |id: &str| {
        sealed(
            id,
            None,
            stamp(remote, 1_800_000_000_000),
            &Payload::TemplateCreate(DocumentCreate {
                title: "Remote".to_string(),
                notes: None,
                content: serde_json::to_string(&simple_template_content()).expect("content serializes"),
                created_at: 1_800_000_000_000,
                initial_product_ts: InitialProductTs::new(),
                legacy_product_ts_floor: None,
            }),
        )
    };
    apply(
        &db,
        &hot_page(remote, vec![remote_template(&kept), remote_template(&lost)], 2),
    )
    .expect("page applies");
    let template_seq = seq_of(&db, "templates", &template, "create");

    // The backup holds this device's writes through the template, and the remote sender's first write.
    heal(&db, &[(own, template_seq), (remote, 1)]);
    drain(&db, 100);

    let rows = outbox(&db);
    assert_eq!(
        targets(&rows)
            .into_iter()
            .map(|(kind, id, group, _)| (kind, id, group))
            .collect::<Vec<_>>(),
        vec![
            (Kind::Templates, lost.clone(), Some(Group::Create)),
            (Kind::Decks, deck.clone(), Some(Group::Create)),
            (Kind::Decks, deck.clone(), Some(Group::Algorithm)),
            (Kind::Decks, deck, Some(Group::Template)),
        ],
        "the deck's synthetic title and notes registers are not writes"
    );
    assert_eq!(
        rows[0].envelope.header.stamp,
        stamp(remote, 1_800_000_000_000),
        "another device's write goes out with that device's stamp"
    );
}

#[test]
fn a_sender_the_restore_does_not_list_has_every_write_re_pushed() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    FakeSpace::default().push(&db);

    heal(&db, &[(Uuid::now_v7(), 1000)]);
    drain(&db, 100);

    let rows = outbox(&db);
    assert_eq!(
        targets(&rows)
            .into_iter()
            .map(|(kind, id, group, _)| (kind, id, group))
            .filter(|(kind, _, _)| *kind != Kind::AlgorithmRevisions)
            .collect::<Vec<_>>(),
        vec![
            (Kind::Algorithms, algorithm, Some(Group::Create)),
            (Kind::Templates, template, Some(Group::Create)),
        ]
    );
    assert!(
        rows.iter()
            .all(|row| row.envelope.header.stamp.device.0 == *own.as_bytes()),
        "re-pushed writes keep the stamps they were written with"
    );
}

#[test]
fn a_lost_entry_and_card_go_out_after_their_deck_and_before_their_tombstones() {
    let db = test_db();
    settings::set_settings(&db, SettingsName::Learning, learning_settings(200, 20, 50, 100))
        .expect("learning settings save");
    enroll(&db);
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let mut space = FakeSpace::default();
    space.push(&db);
    let cutoff = seq_of(&db, "templates", &template, "create");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let card = add_card(&db, &deck, &template, "hola");
    let entry = card_entry_id(&db, &card);
    let gone = add_card(&db, &deck, &template, "adiós");
    let gone_entry = card_entry_id(&db, &gone);
    edit(&db, &card, "hola!");
    grade(&db, &card);
    delete_card_entry(&db, &gone);
    settings::patch_settings(&db, SettingsName::Learning, json!({ "dayStartsAt": "05:00" })).expect("patch saves");
    space.push(&db);

    heal(&db, &[(own, cutoff)]);
    drain(&db, 100);

    let rows = outbox(&db);
    let at = |kind, id: &str, group| position(&rows, kind, id, group);
    assert!(at(Kind::Decks, &deck, Some(Group::Create)) < at(Kind::Decks, &deck, Some(Group::Algorithm)));
    assert!(at(Kind::Decks, &deck, Some(Group::Template)) < at(Kind::Entries, &entry, Some(Group::Create)));
    assert!(at(Kind::Entries, &entry, Some(Group::Create)) < at(Kind::Entries, &entry, Some(Group::Content)));
    assert!(at(Kind::Entries, &entry, Some(Group::Content)) < at(Kind::Cards, &card, Some(Group::Create)));
    assert!(at(Kind::Cards, &card, Some(Group::Create)) < at(Kind::Cards, &card, Some(Group::Scheduling)));
    let review = rows
        .iter()
        .position(|row| row.envelope.header.kind == Kind::Reviews)
        .expect("the review goes out");
    assert!(at(Kind::Cards, &card, Some(Group::Scheduling)) < review);
    assert!(at(Kind::SettingsLearning, "learning", Some(Group::DayStartsAt)) < review);
    let tombstone = at(Kind::Entries, &gone_entry, None);
    assert_eq!(tombstone, rows.len() - 1, "the tombstone goes last");
    assert_eq!(
        rows[tombstone].envelope.header.parent.as_deref(),
        Some(deck.as_str()),
        "an entry's delete still names its deck after the entry row is gone"
    );
}

#[test]
fn a_re_pushed_tags_write_carries_the_rows_tags() {
    let db = replica();
    let own = device(&db);
    note_schema(&db, Kind::Entries, 2);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let mut space = FakeSpace::default();
    space.push(&db);
    let remote = Uuid::now_v7();
    let tags = Payload::EntryTags(EntryTags {
        tags: r#"["spanish::verbs"]"#.to_string(),
    });
    apply(
        &db,
        &hot_page(
            remote,
            vec![sealed(&entry, Some(&deck), stamp(remote, 1_800_000_000_000), &tags)],
            1,
        ),
    )
    .expect("page applies");

    heal(&db, &[(own, 1 << 40), (remote, 0)]);
    drain(&db, 100);

    let rows = outbox(&db);
    assert_eq!(
        targets(&rows),
        vec![(Kind::Entries, entry, Some(Group::Tags), Op::Write)]
    );
    assert_eq!(rows[0].payload, tags, "the tags go out as the row stores them");
    assert_eq!(rows[0].envelope.header.stamp, stamp(remote, 1_800_000_000_000));
}

#[test]
fn a_re_pushed_suspend_carries_the_rows_value() {
    let db = replica();
    let own = device(&db);
    note_write_schemas(
        &db,
        &std::collections::BTreeMap::from([(Kind::Cards.as_wire().to_string(), 2)]),
    )
    .expect("the schemas are noted");
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let entry = add_entry(&db, &deck, &template, "hola");
    let card = entry_card_ids(&db, &entry).remove(0);
    let mut space = FakeSpace::default();
    space.push(&db);
    let remote = Uuid::now_v7();
    let suspended = Payload::CardSuspended(CardSuspended { is_suspended: true });
    let envelope = sealed(&card, Some(&entry), stamp(remote, 1_800_000_000_000), &suspended);
    apply(&db, &hot_page(remote, vec![envelope], 1)).expect("the suspend applies");

    heal(&db, &[(own, 1 << 40), (remote, 0)]);
    drain(&db, 100);

    let rows = outbox(&db);
    assert_eq!(rows.len(), 1);
    assert_eq!(
        (rows[0].envelope.header.id.as_str(), &rows[0].payload),
        (card.as_str(), &suspended)
    );
}

#[test]
fn a_re_pushed_write_carries_its_stored_stamp_and_the_rows_values() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let card = add_card(&db, &deck, &template, "hola");
    let entry = card_entry_id(&db, &card);
    edit(&db, &card, "hola!");
    FakeSpace::default().push(&db);
    let created = origin(&db, "entries", &entry, "create").expect("create origin");
    let content = register(&db, "entries", &entry, "content").expect("content register");

    heal(&db, &[(own, seq_of(&db, "decks", &deck, "template"))]);
    drain(&db, 100);

    let rows = outbox(&db);
    let create_row = &rows[position(&rows, Kind::Entries, &entry, Some(Group::Create))];
    let content_row = &rows[position(&rows, Kind::Entries, &entry, Some(Group::Content))];
    assert_eq!(create_row.envelope.header.stamp.hlc, created.hlc);
    assert_eq!(content_row.envelope.header.stamp.hlc, content.hlc);
    let Payload::EntryCreate(EntryCreate {
        content: created_content,
        initial_product_ts,
        ..
    }) = &create_row.payload
    else {
        panic!("expected an entry create, got {:?}", create_row.payload);
    };
    let current: String = db
        .with_conn(|conn| {
            Ok(conn.query_row(
                "SELECT content FROM entries WHERE id = ?1",
                rusqlite::params![entry],
                |row| row.get(0),
            )?)
        })
        .expect("content reads");
    assert_eq!(*created_content, current, "a create carries the row's current values");
    assert_eq!(initial_product_ts.get("content").copied(), content.product_ts);
    let Payload::EntryContent(edited) = &content_row.payload else {
        panic!("expected entry content, got {:?}", content_row.payload);
    };
    assert_eq!(
        edited.updated_at, content.product_ts,
        "an update carries its register's product time"
    );
    let stored_digest: Vec<u8> = db
        .with_conn(|conn| {
            Ok(conn.query_row(
                "SELECT digest FROM sync_outbox WHERE sender_seq = ?1",
                rusqlite::params![content_row.sender_seq],
                |row| row.get(0),
            )?)
        })
        .expect("digest reads");
    assert_eq!(
        stored_digest,
        digest(&content_row.envelope.encode().expect("envelope encodes"))
            .0
            .to_vec()
    );

    let moved = register(&db, "entries", &entry, "content").expect("content register");
    assert_eq!(
        (moved.sender, moved.sender_seq, moved.hlc),
        (own, content_row.sender_seq, content.hlc),
        "the register names the re-push and keeps its stamp"
    );
    let moved = origin(&db, "entries", &entry, "create").expect("create origin");
    assert_eq!((moved.sender_seq, moved.hlc), (create_row.sender_seq, created.hlc));
    assert_eq!(
        count(
            &db,
            "SELECT COUNT(*) FROM sync_cohorts WHERE state = 'fixed' AND has_consumed = 1"
        ),
        1,
        "the batch is one fixed cohort"
    );
}

#[test]
fn a_waiting_write_moves_behind_the_create_it_needs_and_one_in_flight_goes_again() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let sent_card = add_card(&db, &deck, &template, "sent");
    let waiting_card = add_card(&db, &deck, &template, "waiting");
    let (sent, waiting) = (card_entry_id(&db, &sent_card), card_entry_id(&db, &waiting_card));
    FakeSpace::default().push(&db);
    heal(&db, &[(own, seq_of(&db, "decks", &deck, "template"))]);
    edit(&db, &sent_card, "sent!");
    push_batch(&db, 1000, usize::MAX).expect("the edit goes in flight while the scan runs");
    edit(&db, &waiting_card, "waiting!");
    let before = outbox(&db);
    let waiting_bytes = before[position(&before, Kind::Entries, &waiting, Some(Group::Content))]
        .envelope
        .encode()
        .expect("envelope encodes");

    drain(&db, 100);

    let rows = outbox(&db);
    let waiting_rows: Vec<&OutboxEntry> = rows
        .iter()
        .filter(|row| row.envelope.header.id == waiting && row.envelope.header.group == Some(Group::Content))
        .collect();
    assert_eq!(waiting_rows.len(), 1, "a waiting write is not duplicated");
    assert_eq!(
        waiting_rows[0].envelope.encode().expect("envelope encodes"),
        waiting_bytes
    );
    assert!(
        position(&rows, Kind::Entries, &waiting, Some(Group::Create))
            < position(&rows, Kind::Entries, &waiting, Some(Group::Content)),
        "the waiting edit moved behind its entry's create"
    );
    assert_eq!(
        register(&db, "entries", &waiting, "content")
            .expect("register")
            .sender_seq,
        waiting_rows[0].sender_seq,
        "the register follows the moved row"
    );

    let sent_rows: Vec<&OutboxEntry> = rows
        .iter()
        .filter(|row| row.envelope.header.id == sent && row.envelope.header.group == Some(Group::Content))
        .collect();
    assert_eq!(
        sent_rows.iter().map(|row| row.in_flight).collect::<Vec<_>>(),
        vec![true, false],
        "the scan does not tell which server a write in flight went to, so it goes out again"
    );
    assert!(
        position(&rows, Kind::Entries, &sent, Some(Group::Create))
            < rows
                .iter()
                .position(|row| {
                    row.envelope.header.id == sent
                        && row.envelope.header.group == Some(Group::Content)
                        && !row.in_flight
                })
                .expect("the second copy is waiting")
    );
}

#[test]
fn a_capped_batch_resumes_where_it_stopped() {
    let build = || {
        let db = replica();
        let algorithm = add_algorithm(&db, "FSRS");
        let template = add_template(&db, "Basic");
        let deck = add_deck(&db, &algorithm, &template, "Spanish");
        for front in ["a", "b", "c"] {
            add_card(&db, &deck, &template, front);
        }
        FakeSpace::default().push(&db);
        heal(&db, &[]);
        db
    };
    let whole = build();
    let batched = build();

    assert_eq!(drain(&whole, 100), 1);
    assert!(drain(&batched, 2) > 3, "a cap of 2 takes several batches");

    let shape = |db: &Database| {
        targets(&outbox(db))
            .into_iter()
            .map(|(kind, _, group, op)| (kind, group, op))
            .collect::<Vec<_>>()
    };
    assert_eq!(shape(&batched), shape(&whole));
    assert_eq!(
        count(&batched, "SELECT COUNT(*) FROM sync_heal_cutoffs")
            + count(&batched, "SELECT COUNT(*) FROM sync_state WHERE heal_step IS NOT NULL"),
        0,
        "a finished scan clears its state"
    );
}

#[test]
fn a_scan_with_nothing_above_the_cutoff_stops_each_call_at_the_row_cap() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    FakeSpace::default().push(&db);
    // More entries and cards than two calls may scan, each created at a seq the restored server holds.
    db.with_conn(|conn| {
        conn.execute(
            r#"
            WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)
            INSERT INTO entries (id, deck_id, template_id, content, created_at)
            SELECT printf('card-%06d', i), ?2, ?3, '{}', 0 FROM n
            "#,
            rusqlite::params![2 * SCAN_ROWS + 1, deck, template],
        )?;
        conn.execute(
            r#"
            INSERT INTO cards (id, entry_id, deck_id, layout_id, created_at)
            SELECT e.id, e.id, e.deck_id, json_extract(t.content, '$.layouts[0].id'), 0
            FROM entries e JOIN templates t ON t.id = e.template_id
            WHERE e.id LIKE 'card-%'
            "#,
            [],
        )?;
        conn.execute(
            r#"
            INSERT INTO sync_origins (kind, id, group_name, hlc, stamp_device, sender, sender_seq)
            SELECT 'cards', id, 'create', 1, ?1, ?1, 1 FROM cards WHERE id LIKE 'card-%'
            "#,
            [own.as_bytes().as_slice()],
        )?;
        Ok(())
    })
    .expect("cards seed");
    heal(&db, &[(own, 1 << 40)]);

    // How far into the entries, then the cards, each call left the scan.
    let mut reached = Vec::new();
    while heal_batch(&db, 500, usize::MAX).expect("heal batch runs") == Heal::Pending {
        reached.push(count(
            &db,
            r#"
            SELECT CASE s.heal_step
                WHEN 'entries' THEN (SELECT COUNT(*) FROM entries WHERE id <= s.heal_after_id)
                WHEN 'cards' THEN (SELECT COUNT(*) FROM entries)
                    + (SELECT COUNT(*) FROM cards WHERE id <= s.heal_after_id)
                ELSE 0
            END
            FROM sync_state s
            "#,
        ));
        assert!(reached.len() <= 8, "the scan ends");
    }

    let cap = i64::try_from(SCAN_ROWS).expect("the cap fits");
    assert!(reached.len() >= 2, "one call does not scan every card: {reached:?}");
    let mut before = 0;
    for after in reached {
        assert!(after > before, "every call moves the scan on");
        assert!(after - before <= cap, "no call scans more than the cap");
        before = after;
    }
    assert!(outbox(&db).is_empty(), "nothing goes out again");
    assert_eq!(
        count(&db, "SELECT COUNT(*) FROM sync_state WHERE heal_step IS NOT NULL"),
        0,
        "the scan finishes"
    );
}

#[test]
fn a_restore_during_a_heal_lowers_the_cutoffs_and_restarts_the_scan() {
    let db = replica();
    let own = device(&db);
    let other = Uuid::now_v7();
    for title in ["a", "b", "c"] {
        add_template(&db, title);
    }
    FakeSpace::default().push(&db);
    db.with_conn(|conn| {
        conn.execute(
            "UPDATE sync_state SET cursor_hot = 50, cursor_cold = 7 WHERE id = 1",
            [],
        )?;
        Ok(())
    })
    .expect("cursors set");
    begin_heal(&db, RESTORED, 40, 9, &[(own, 2), (other, 5)], 2).expect("heal begins");
    assert_eq!(heal_batch(&db, 1, usize::MAX).expect("batch runs"), Heal::Pending);

    let second = Uuid::now_v7();
    begin_heal(&db, second, 60, 3, &[(own, 1)], 1).expect("second heal begins");

    let cutoffs = |db: &Database| {
        db.with_conn(|conn| {
            let rows = conn
                .prepare("SELECT sender, last_seq FROM sync_heal_cutoffs")?
                .query_map([], |row| Ok((row.get::<_, Vec<u8>>(0)?, row.get::<_, i64>(1)?)))?
                .collect::<Result<Vec<_>, _>>()?;
            Ok(rows)
        })
        .expect("cutoffs read")
    };
    assert_eq!(
        cutoffs(&db),
        vec![(own.as_bytes().to_vec(), 1)],
        "the lower cutoff wins, and a sender the second restore omits counts as 0"
    );
    assert_eq!(
        count(
            &db,
            "SELECT heal_step = 'algorithms' AND heal_after_id IS NULL FROM sync_state"
        ),
        1,
        "the scan restarts"
    );
    assert_eq!(
        count(&db, "SELECT cursor_hot FROM sync_state"),
        40,
        "a cursor never moves forward"
    );
    assert_eq!(count(&db, "SELECT cursor_cold FROM sync_state"), 3);
    assert_eq!(
        count(&db, &format!("SELECT epoch = x'{}' FROM sync_state", second.simple())),
        1
    );

    begin_heal(&db, second, 60, 3, &[(own, 9)], 9).expect("third heal begins");
    assert_eq!(
        cutoffs(&db),
        vec![(own.as_bytes().to_vec(), 1)],
        "a higher cutoff does not raise it"
    );
}

#[test]
fn neither_a_re_stamp_nor_a_switch_changes_a_re_pushed_stamp() {
    let db = replica();
    let own = device(&db);
    let template = add_template(&db, "Basic");
    FakeSpace::default().push(&db);
    let written = origin(&db, "templates", &template, "create").expect("origin").hlc;
    heal(&db, &[(own, 0)]);
    drain(&db, 100);

    restamp_local_cohorts(&db, 1_900_000_000_000).expect("re-stamp runs");
    let new_device = Uuid::now_v7();
    switch_device(&db, new_device, &[], &starter(), false, None).expect("switch runs");

    let rows = outbox(&db);
    let row = &rows[position(&rows, Kind::Templates, &template, Some(Group::Create))];
    assert_eq!(row.envelope.header.stamp.hlc, written);
    assert_eq!(row.envelope.header.stamp.device.0, *own.as_bytes());
    assert_eq!(
        count(&db, "SELECT COUNT(*) FROM sync_cohorts WHERE state <> 'fixed'"),
        0
    );
    let moved = origin(&db, "templates", &template, "create").expect("origin");
    assert_eq!((moved.sender, moved.sender_seq), (new_device, row.sender_seq));
}

#[test]
fn a_re_bootstrap_keeps_a_create_the_heal_has_not_reached() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    FakeSpace::default().push(&db);
    heal(&db, &[(own, seq_of(&db, "templates", &template, "create"))]);

    begin_rebase(&db).expect("re-bootstrap begins");
    finish_rebase(&db, 0, 0, &starter()).expect("re-bootstrap ends");

    assert_eq!(
        count(&db, &format!("SELECT COUNT(*) FROM decks WHERE id = '{deck}'")),
        1
    );
    assert_eq!(
        count(&db, &format!("SELECT COUNT(*) FROM templates WHERE id = '{template}'")),
        0,
        "a create the backup holds and the snapshot lacks is gone, as before"
    );
}

#[test]
fn a_file_waiting_for_add_or_replace_only_takes_the_new_epoch() {
    let db = replica();
    add_template(&db, "Basic");
    koloda::repo::sync::join::begin_import(
        &db,
        Uuid::now_v7(),
        crate::common::sync::SPACE,
        crate::common::sync::EPOCH,
        "https://sync.test",
    )
    .expect("claim records");

    heal(&db, &[]);

    assert_eq!(
        count(&db, "SELECT heal_step IS NULL FROM sync_state"),
        1,
        "no scan starts"
    );
    assert_eq!(
        count(&db, &format!("SELECT epoch = x'{}' FROM sync_state", RESTORED.simple())),
        1
    );
}

#[test]
fn a_waiting_bulk_delete_moves_once_however_many_of_its_tombstones_the_scan_meets() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let doomed: Vec<String> = ["a", "b", "c"]
        .into_iter()
        .map(|front| add_entry(&db, &deck, &template, front))
        .collect();
    FakeSpace::default().push(&db);
    let cutoff = seq_of(&db, "templates", &template, "create");
    // Three tombstones in one commit, never sent; the deck's create is one the backup lacks.
    koloda::repo::entries::delete_entries(&db, koloda::domain::entries::DeleteEntriesData { ids: doomed.clone() })
        .expect("entries are deleted");
    let before = count(&db, "SELECT next_sender_seq FROM sync_state");

    heal(&db, &[(own, cutoff)]);
    drain(&db, 100);

    let rows = outbox(&db);
    let tombstones: Vec<usize> = doomed
        .iter()
        .map(|entry| position(&rows, Kind::Entries, entry, None))
        .collect();
    assert!(
        tombstones.iter().all(|at| *at >= rows.len() - 3),
        "the bulk delete waits behind the re-push"
    );
    let re_pushed = i64::try_from(rows.len() - 3).expect("fits");
    assert_eq!(
        count(&db, "SELECT next_sender_seq FROM sync_state") - before,
        re_pushed + 3,
        "the bulk delete moved once"
    );
}

#[test]
fn waiting_edits_met_inside_a_batch_land_behind_it_and_leave_no_gap() {
    for max_envelopes in [5, 100] {
        let db = replica();
        let own = device(&db);
        let algorithm = add_algorithm(&db, "FSRS");
        let template = add_template(&db, "Basic");
        let deck = add_deck(&db, &algorithm, &template, "Spanish");
        let cards: Vec<String> = (0..6)
            .map(|index| add_card(&db, &deck, &template, &format!("card {index}")))
            .collect();
        FakeSpace::default().push(&db);
        let edited = [card_entry_id(&db, &cards[1]), card_entry_id(&db, &cards[4])];
        edit(&db, &cards[1], "waiting");
        edit(&db, &cards[4], "waiting");

        heal(&db, &[(own, 0)]);
        drain(&db, max_envelopes);

        let rows = outbox(&db);
        let edits = edited.clone().map(|entry| {
            let edit = position(&rows, Kind::Entries, &entry, Some(Group::Content));
            assert!(position(&rows, Kind::Entries, &entry, Some(Group::Create)) < edit);
            edit
        });
        assert!(edits[0] < edits[1], "the edits keep the order the user made them in");
        for row in &rows {
            let commit_id = row.envelope.header.commit_id;
            let seqs: Vec<i64> = rows
                .iter()
                .filter(|other| other.envelope.header.commit_id == commit_id)
                .map(|other| other.sender_seq)
                .collect();
            assert!(
                seqs.windows(2).all(|pair| pair[1] == pair[0] + 1),
                "batches of {max_envelopes}: a commit's seqs have a gap: {seqs:?}"
            );
        }
    }
}

/// A server restored from before it held the deck answers a write that names the deck `existence`, not `held`.
#[test]
fn a_released_create_stays_before_a_write_in_flight_that_needs_it() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let next_algorithm = add_algorithm(&db, "Other");
    let template = add_template(&db, "Basic");
    FakeSpace::default().push(&db);
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let batch = push_batch(&db, 1000, usize::MAX).expect("the deck goes in flight");
    let outcomes: Vec<PushOutcome> = batch
        .items
        .iter()
        .map(|item| PushOutcome {
            sender_seq: item.sender_seq,
            outcome: Outcome::Held {
                reason: HeldReason::Quota,
            },
            replayed: false,
            missing_attachments: Vec::new(),
        })
        .collect();
    settle_push(&db, &batch, &outcomes, &starter()).expect("the full space holds the deck");
    point_deck_at(&db, &deck, &next_algorithm);
    push_batch(&db, 1000, usize::MAX).expect("the pointer goes in flight");

    heal(&db, &[(own, 0)]);
    release_held(&db).expect("the restored space has room");
    drain(&db, 100);

    let waiting: Vec<(Option<Group>, Option<String>)> = outbox(&db)
        .into_iter()
        .filter(|row| row.envelope.header.id == deck && !row.in_flight)
        .map(|row| (row.envelope.header.group, row.envelope.header.refs.algorithm_id))
        .collect();
    assert_eq!(
        waiting,
        vec![
            (Some(Group::Create), None),
            (Some(Group::Algorithm), Some(next_algorithm)),
            (Some(Group::Template), None),
        ]
    );
}

#[test]
fn a_waiting_repair_stays_behind_the_default_it_names() {
    let db = replica();
    let own = device(&db);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let card = add_card(&db, &deck, &template, "hola");
    FakeSpace::default().push(&db);
    // The edit waits in front of the repair. The scan meets the repair first, with the deck, and the edit in a later
    // batch, whose move takes the default along.
    edit(&db, &card, "waiting");
    let remote = Uuid::now_v7();
    let tombstone = Payload::Delete {
        kind: Kind::Algorithms,
        delete: Delete { successor: None },
    };
    let envelopes = vec![sealed(&algorithm, None, stamp(remote, 1_000_000_000_000), &tombstone)];
    apply(&db, &hot_page(remote, envelopes, 1)).expect("the tombstone applies");

    heal(&db, &[(own, 0)]);
    drain(&db, 1);

    let rows = outbox(&db);
    let pointer = position(&rows, Kind::Decks, &deck, Some(Group::Algorithm));
    let named = rows[pointer]
        .envelope
        .header
        .refs
        .algorithm_id
        .clone()
        .expect("the pointer names one");
    assert!(position(&rows, Kind::Algorithms, &named, Some(Group::Create)) < pointer);
}

/// The deck moves that wait for a raise.
fn waiting_moves(db: &Database) -> Vec<(i64, Envelope)> {
    db.with_conn(|conn| {
        let rows = conn
            .prepare(
                "SELECT sender_seq, envelope FROM sync_held WHERE group_name = 'parent' AND reason = 'space_schema'",
            )?
            .query_map([], |row| Ok((row.get(0)?, row.get::<_, Vec<u8>>(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    })
    .expect("held writes read")
    .into_iter()
    .map(|(sender_seq, bytes)| (sender_seq, Envelope::decode(&bytes).expect("envelope decodes")))
    .collect()
}

/// A replica whose space writes `decks` at schema 2, with a move of `deck` under `parent` that did not go out yet.
fn decks_with_a_move() -> (Database, String, [String; 2]) {
    let db = replica();
    note_schema(&db, Kind::Decks, 2);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let [deck, parent, other] =
        ["Spanish", "Languages", "Romance"].map(|title| add_deck(&db, &algorithm, &template, title));
    let current = get_deck(&db, &deck).expect("deck reads").expect("deck exists");
    update_deck(
        &db,
        UpdateDeckData {
            id: deck.clone(),
            values: UpdateDeckValues {
                title: current.title,
                algorithm_id: current.algorithm_id,
                template_id: current.template_id,
                notes: current.notes,
                description: current.description,
                parent_id: Some(Some(parent.clone())),
            },
        },
    )
    .expect("the deck moves");
    (db, deck, [parent, other])
}

/// A replica whose space took a move of `deck` under `parent` at `decks` schema 2, and was then restored to schema 1.
fn restored_below_a_move() -> (Database, String, [String; 2]) {
    let (db, deck, others) = decks_with_a_move();
    FakeSpace::default().push(&db);
    note_schema(&db, Kind::Decks, 1);
    (db, deck, others)
}

#[test]
fn a_write_the_restored_space_does_not_take_waits_once_and_goes_out_after_the_raise() {
    let (db, deck, _) = restored_below_a_move();
    let moved = register(&db, "decks", &deck, "parent").expect("parent register");

    for _ in 0..2 {
        heal(&db, &[]);
        drain(&db, 100);
    }

    let waiting = waiting_moves(&db);
    assert_eq!(waiting.len(), 1, "a second scan holds nothing new");
    let (sender_seq, envelope) = &waiting[0];
    assert_eq!(envelope.header.stamp.hlc, moved.hlc, "the write keeps its stamp");
    let held = register(&db, "decks", &deck, "parent").expect("parent register");
    assert_eq!((held.sender, held.sender_seq), (device(&db), *sender_seq));
    assert!(outbox(&db)
        .iter()
        .all(|row| row.envelope.header.group != Some(Group::Parent)));

    note_schema(&db, Kind::Decks, 2);

    let rows = outbox(&db);
    let row = &rows[position(&rows, Kind::Decks, &deck, Some(Group::Parent))];
    assert_eq!(row.envelope.header.stamp.hlc, moved.hlc);
    assert!(waiting_moves(&db).is_empty());
}

#[test]
fn a_restore_takes_only_the_rows_the_server_never_consumed_out_of_flight() {
    let db = replica();
    let own = device(&db);
    note_schema(&db, Kind::Decks, 2);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    let batch = push_batch(&db, 1000, usize::MAX).expect("the library goes in flight");
    push_lost(&db, &batch).expect("the reply is lost");
    let sent = outbox(&db);
    let consumed = sent[position(&sent, Kind::Templates, &template, Some(Group::Create))].sender_seq;
    let written = origin(&db, "decks", &deck, "create").expect("the deck's origin").hlc;

    heal(&db, &[(own, u64::try_from(consumed).expect("seq is non-negative"))]);

    let in_flight = outbox(&db);
    assert!(!in_flight.is_empty());
    assert!(
        in_flight.iter().all(|row| row.in_flight && row.sender_seq <= consumed),
        "the rows the restored server consumed keep their bytes for a replay"
    );
    note_schema(&db, Kind::Decks, 1);
    drain(&db, 100);
    let rows = outbox(&db);
    let create = &rows[position(&rows, Kind::Decks, &deck, Some(Group::Create))];
    assert!(!create.in_flight);
    let deck_creates = targets(&rows)
        .into_iter()
        .filter(|(_, id, group, _)| *id == deck && *group == Some(Group::Create))
        .count();
    assert_eq!(deck_creates, 1, "the old bytes do not go out as well");
    assert_eq!(
        create.envelope.header.schema, 1,
        "the scan seals it at the restored schema"
    );
    assert_eq!(create.envelope.header.stamp.hlc, written, "it keeps its stamp");
}

#[test]
fn a_write_held_for_room_goes_back_at_the_schema_a_restored_space_takes() {
    type GoBack = fn(&Database);
    let cases: [(&str, GoBack); 2] = [
        ("the space has room", |db| {
            release_held(db).expect("the held writes go back");
        }),
        ("the file forks", |db| {
            switch_device(db, Uuid::now_v7(), &[], &starter(), false, None).expect("the switch runs");
        }),
    ];
    for (name, go_back) in cases {
        let (db, deck, [parent, other]) = decks_with_a_move();
        let batch = push_batch(&db, 1000, usize::MAX).expect("the push goes out");
        let outcomes: Vec<PushOutcome> = batch
            .items
            .iter()
            .map(|item| PushOutcome {
                sender_seq: item.sender_seq,
                outcome: Outcome::Held {
                    reason: HeldReason::Quota,
                },
                replayed: false,
                missing_attachments: Vec::new(),
            })
            .collect();
        settle_push(&db, &batch, &outcomes, &starter()).expect("the full space holds every write");
        note_schema(&db, Kind::Decks, 1);

        go_back(&db);

        let rows = outbox(&db);
        for id in [&deck, &parent, &other] {
            let row = &rows[position(&rows, Kind::Decks, id, Some(Group::Create))];
            assert_eq!(row.envelope.header.schema, 1, "{name}");
        }
        assert!(
            rows.iter().all(|row| row.envelope.header.group != Some(Group::Parent)),
            "{name}"
        );
        assert_eq!(waiting_moves(&db).len(), 1, "{name}: the move waits for the next raise");

        note_schema(&db, Kind::Decks, 2);

        let rows = outbox(&db);
        position(&rows, Kind::Decks, &deck, Some(Group::Parent));
        assert!(waiting_moves(&db).is_empty(), "{name}");
    }
}

#[test]
fn a_waiting_write_that_a_newer_one_beat_gives_way_to_it() {
    let (db, deck, [_, other]) = restored_below_a_move();
    heal(&db, &[]);
    drain(&db, 100);
    let remote = Uuid::now_v7();
    let newer = Payload::DeckParent(DeckParent {
        parent_id: Some(other),
        updated_at: None,
    });
    let wrote_at = stamp(remote, NEW_MS);
    apply(&db, &hot_page(remote, vec![sealed(&deck, None, wrote_at, &newer)], 1)).expect("the page applies");

    heal(&db, &[]);
    drain(&db, 100);

    let waiting = waiting_moves(&db);
    assert_eq!(waiting.len(), 1);
    assert_eq!(waiting[0].1.header.stamp, wrote_at);
}

#[test]
fn only_a_restore_from_before_the_last_bootstrap_takes_a_new_snapshot() {
    type Finish = fn(&Database);
    let finishes: [(&str, Finish); 2] = [
        ("a bootstrap", |db| {
            finish_bootstrap(db, 40, 9, &starter()).expect("the bootstrap finishes");
        }),
        ("a re-bootstrap", |db| {
            begin_rebase(db).expect("the re-bootstrap begins");
            finish_rebase(db, 40, 9, &starter()).expect("the re-bootstrap finishes");
        }),
    ];
    for (name, finish) in finishes {
        for (restored, expected) in [((40, 7), (40, 7, 0)), ((60, 12), (50, 9, 0)), ((39, 9), (39, 9, 1))] {
            let db = replica();
            finish(&db);
            db.with_conn(|conn| {
                conn.execute("UPDATE sync_state SET cursor_hot = 50", [])?;
                Ok(())
            })
            .expect("later pulls move the cursor");

            begin_heal(&db, RESTORED, restored.0, restored.1, &[], 0).expect("heal begins");

            let state = (
                count(&db, "SELECT cursor_hot FROM sync_state"),
                count(&db, "SELECT cursor_cold FROM sync_state"),
                count(&db, "SELECT is_rebasing FROM sync_state"),
            );
            assert_eq!(state, expected, "{name} at (40, 9), then a restore to {restored:?}");
        }
    }
}

#[test]
fn a_heal_sends_a_decks_description_again_apart_from_its_notes() {
    let db = replica();
    note_schema(&db, Kind::Decks, Kind::Decks.spec().schema);
    let algorithm = add_algorithm(&db, "FSRS");
    let template = add_template(&db, "Basic");
    let deck = add_deck(&db, &algorithm, &template, "Spanish");
    update_deck(
        &db,
        UpdateDeckData {
            id: deck.clone(),
            values: UpdateDeckValues {
                title: "Spanish".to_string(),
                algorithm_id: algorithm,
                template_id: template,
                notes: Some("verbs first".to_string()),
                description: Some("by the author".to_string()),
                parent_id: None,
            },
        },
    )
    .expect("the deck is saved");
    FakeSpace::default().push(&db);

    heal(&db, &[]);
    drain(&db, 100);

    let rows = outbox(&db);
    let row = &rows[position(&rows, Kind::Decks, &deck, Some(Group::Description))];
    let Payload::DeckDescription(sent) = &row.payload else {
        panic!("a description payload");
    };
    assert_eq!(sent.description.as_deref(), Some("by the author"));
}

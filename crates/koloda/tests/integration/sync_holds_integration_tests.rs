//! Pull pages that meet an envelope this app cannot read (`crates/koloda-sync-proto/PROTOCOL.md` §Corrupt envelopes,
//! §Schema versions): what applies, where the cursor stops, and which hold is reported.

use std::time::{SystemTime, UNIX_EPOCH};

use ciborium::Value;
use koloda::app::db::Database;
use koloda::domain::cards::UpdateCardProgress;
use koloda::domain::decks::{UpdateDeckData, UpdateDeckValues};
use koloda::domain::lessons::LessonResultData;
use koloda::domain::reviews::InsertReviewData;
use koloda::domain::seed_ids::SEED_ALGORITHM_SIMPLE_ID;
use koloda::domain::settings::SettingsName;
use koloda::repo::algorithms::get_algorithms;
use koloda::repo::cards::{get_card, get_cards};
use koloda::repo::decks::{get_deck, get_decks, update_deck};
use koloda::repo::entries::get_tags;
use koloda::repo::lessons::submit_lesson_result;
use koloda::repo::reviews::get_todays_review_totals;
use koloda::repo::settings::get_settings;
use koloda::repo::sync::apply::{apply_page, apply_snapshot_page, Applied, Hold, HoldReason, Page, PageEntry};
use koloda::repo::templates::get_templates;
use koloda_sync_proto::envelope::Envelope;
use koloda_sync_proto::payload::{
    CardReset, CardScheduling, DefaultAlgorithm, Delete, EntryContent, EntryTags, JsonContent, Payload, Review,
    SettingValue,
};
use koloda_sync_proto::registry::{Kind, Lane};
use uuid::Uuid;

use crate::common::fixtures::{add_algorithm, add_card, add_deck, add_template, card_entry_id};
use crate::common::sync::{count, cursor, device, outbox, register, replica, sealed, seeded_replica, stamp, starter};

/// Which pending write a case damages: its kind, id, and group.
type Target = fn(&Written) -> (Kind, String, &'static str);
type Damage = fn(&Envelope) -> Vec<u8>;

struct Written {
    algorithm: String,
    template: String,
    deck: String,
    /// The first card, and its entry.
    first: String,
    first_entry: String,
    /// The second card, and its entry.
    second: String,
    second_entry: String,
}

/// On the writer: an algorithm, a template, a deck, an entry with its card, a deck rename, then a second entry with
/// its card, in that order.
fn write_deck(writer: &Database) -> Written {
    let algorithm = add_algorithm(writer, "FSRS");
    let template = add_template(writer, "Basic");
    let deck = add_deck(writer, &algorithm, &template, "Spanish");
    let first = add_card(writer, &deck, &template, "hola");
    let current = get_deck(writer, &deck).expect("deck reads").expect("deck exists");
    update_deck(
        writer,
        UpdateDeckData {
            id: deck.clone(),
            values: UpdateDeckValues {
                title: "Renamed".to_string(),
                algorithm_id: current.algorithm_id,
                template_id: current.template_id,
                notes: current.notes,
                description: current.description,
                parent_id: None,
            },
        },
    )
    .expect("deck renames");
    let second = add_card(writer, &deck, &template, "adiós");
    Written {
        algorithm,
        template,
        deck,
        first_entry: card_entry_id(writer, &first),
        first,
        second_entry: card_entry_id(writer, &second),
        second,
    }
}

fn grade(db: &Database, card: &str) {
    let stored = get_card(db, card).expect("card reads").expect("card exists");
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
                last_reviewed_at: stored.last_reviewed_at,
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

/// The writer's pending envelopes in one lane as one page from it, each at the lane seq of its position.
/// The first entry `pick` matches is replaced by `damage`'s bytes; returns the page and that entry's seq.
fn page_from(
    writer: &Database,
    lane: Lane,
    pick: impl Fn(&Envelope) -> bool,
    damage: impl Fn(&Envelope) -> Vec<u8>,
) -> (Page, i64) {
    let sender = device(writer);
    let mut damaged = None;
    let entries: Vec<PageEntry> = outbox(writer)
        .into_iter()
        .filter(|entry| entry.envelope.header.kind.spec().lane == lane)
        .enumerate()
        .map(|(index, entry)| {
            let seq = i64::try_from(index).expect("index fits") + 1;
            let envelope = if damaged.is_none() && pick(&entry.envelope) {
                damaged = Some(seq);
                damage(&entry.envelope)
            } else {
                entry.envelope.encode().expect("envelope encodes")
            };
            PageEntry {
                seq,
                sender,
                sender_seq: entry.sender_seq,
                envelope,
            }
        })
        .collect();
    let scanned_through = i64::try_from(entries.len()).expect("length fits");
    (
        Page {
            lane,
            entries,
            scanned_through,
        },
        damaged.expect("an entry matches the pick"),
    )
}

fn whole_page(writer: &Database, lane: Lane) -> Page {
    let (page, _) = page_from(
        writer,
        lane,
        |_| true,
        |envelope| envelope.encode().expect("envelope encodes"),
    );
    page
}

fn is_group<'a>(kind: Kind, id: &'a str, group: &'static str) -> impl Fn(&Envelope) -> bool + 'a {
    move |envelope| {
        envelope.header.kind == kind
            && envelope.header.id == id
            && envelope.header.group.map(|group| group.as_wire()) == Some(group)
    }
}

fn unreadable_payload(envelope: &Envelope) -> Vec<u8> {
    Envelope {
        header: envelope.header.clone(),
        payload: vec![0xff, 0x00],
    }
    .encode()
    .expect("envelope encodes")
}

fn garbage(_: &Envelope) -> Vec<u8> {
    vec![0xff, 0x00, 0x13]
}

/// The envelope with the first occurrence of `from` in its bytes replaced by `to`, which has the same length, so the
/// CBOR stays well-formed.
fn renamed(envelope: &Envelope, from: &str, to: &str) -> Vec<u8> {
    assert_eq!(from.len(), to.len());
    let mut bytes = envelope.encode().expect("envelope encodes");
    let at = bytes
        .windows(from.len())
        .position(|window| window == from.as_bytes())
        .expect("the envelope holds the text");
    bytes
        .get_mut(at..at + from.len())
        .expect("the text is inside the bytes")
        .copy_from_slice(to.as_bytes());
    bytes
}

/// `map`'s CBOR with one more key, as a newer app would write it.
fn with_key(map: &[u8], key: &str) -> Vec<u8> {
    let mut entries = ciborium::from_reader::<Value, _>(map)
        .expect("the map is CBOR")
        .into_map()
        .expect("the CBOR is a map");
    entries.push((Value::Text(key.to_string()), Value::Bytes(vec![1; 16])));
    let mut bytes = Vec::new();
    ciborium::into_writer(&Value::Map(entries), &mut bytes).expect("the map encodes");
    bytes
}

/// A frame around header bytes `Header` cannot build, with `envelope`'s payload.
fn framed(header: Vec<u8>, envelope: &Envelope) -> Vec<u8> {
    let frame = Value::Map(vec![
        (Value::Text("header".to_string()), Value::Bytes(header)),
        (
            Value::Text("payload".to_string()),
            Value::Bytes(envelope.payload.clone()),
        ),
    ]);
    let mut bytes = Vec::new();
    ciborium::into_writer(&frame, &mut bytes).expect("the frame encodes");
    bytes
}

fn with_header_key(envelope: &Envelope) -> Vec<u8> {
    framed(
        with_key(&envelope.header.encode().expect("header encodes"), "key_id"),
        envelope,
    )
}

/// A schema above this app's for every kind.
fn newer_schema() -> u32 {
    Kind::ALL
        .into_iter()
        .map(|kind| kind.spec().schema)
        .max()
        .unwrap_or_default()
        + 1
}

/// The header at the next schema with an attachment ref its group lacks, as a schema that adds one would write it.
fn newer_schema_with_ref(envelope: &Envelope) -> Vec<u8> {
    let header = envelope.header.encode().expect("header encodes");
    let mut entries = ciborium::from_reader::<Value, _>(header.as_slice())
        .expect("the header is CBOR")
        .into_map()
        .expect("the CBOR is a map");
    for (key, value) in &mut entries {
        if key.as_text() == Some("schema") {
            *value = Value::Integer(newer_schema().into());
        }
    }
    let at = entries
        .iter()
        .position(|(key, _)| key.as_text() == Some("group"))
        .expect("a write names its group");
    let refs = Value::Map(vec![(
        Value::Text("attachment_ids".to_string()),
        Value::Array(vec![Value::Text("a".repeat(64))]),
    )]);
    entries.insert(at, (Value::Text("refs".to_string()), refs));
    let mut bytes = Vec::new();
    ciborium::into_writer(&Value::Map(entries), &mut bytes).expect("the header encodes");
    framed(bytes, envelope)
}

fn with_payload_key(envelope: &Envelope) -> Vec<u8> {
    Envelope {
        header: envelope.header.clone(),
        payload: with_key(&envelope.payload, "subtitle"),
    }
    .encode()
    .expect("envelope encodes")
}

// WHY: edits the encoded header, since a schema that has no group of this name does not encode through `Header`.
fn at_schema(envelope: &Envelope, schema: u32) -> Vec<u8> {
    let header = envelope.header.encode().expect("header encodes");
    let mut entries = ciborium::from_reader::<Value, _>(header.as_slice())
        .expect("the header is CBOR")
        .into_map()
        .expect("the CBOR is a map");
    for (key, value) in &mut entries {
        if key.as_text() == Some("schema") {
            *value = Value::Integer(schema.into());
        }
    }
    let mut bytes = Vec::new();
    ciborium::into_writer(&Value::Map(entries), &mut bytes).expect("the header encodes");
    framed(bytes, envelope)
}

fn apply_held(db: &Database, page: &Page) -> Applied {
    apply_page(db, page, &starter()).expect("page applies")
}

fn hold(lane: Lane, seq: i64, reason: HoldReason) -> Option<Hold> {
    Some(Hold { lane, seq, reason })
}

fn now_ms() -> u64 {
    u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock is past the epoch")
            .as_millis(),
    )
    .expect("now fits")
}

#[test]
fn a_corrupt_create_or_update_stops_the_hot_page_before_it() {
    // Which entry is damaged, and whether the first card, the rename, and the second card applied.
    let cases: [(&str, Target, [bool; 3]); 2] = [
        (
            "card create",
            |written| (Kind::Cards, written.first.clone(), "create"),
            [false, false, false],
        ),
        (
            "deck title",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            [true, false, false],
        ),
    ];
    for (case, target, [has_first, is_renamed, has_second]) in cases {
        let (writer, reader) = (replica(), replica());
        let written = write_deck(&writer);
        let (kind, id, group) = target(&written);
        let (page, seq) = page_from(&writer, Lane::Hot, is_group(kind, &id, group), unreadable_payload);

        let applied = apply_held(&reader, &page);

        assert_eq!(
            applied.hold,
            hold(Lane::Hot, seq, HoldReason::CorruptEnvelope),
            "{case}"
        );
        assert_eq!(
            cursor(&reader, Lane::Hot),
            seq - 1,
            "{case}: the cursor stops below the entry"
        );
        let deck = get_deck(&reader, &written.deck)
            .unwrap()
            .expect("the deck before it applied");
        assert_eq!(deck.title == "Renamed", is_renamed, "{case}");
        assert_eq!(
            get_card(&reader, &written.first).unwrap().is_some(),
            has_first,
            "{case}"
        );
        assert_eq!(
            get_card(&reader, &written.second).unwrap().is_some(),
            has_second,
            "{case}"
        );
    }
}

/// The review with another rating, sealed as its writer would have sealed it.
fn rated(envelope: &Envelope, rating: i64) -> Vec<u8> {
    reviewed(envelope, |review| review.rating = rating)
}

/// The review changed by `edit`, sealed as its writer would have sealed it.
fn reviewed(envelope: &Envelope, edit: impl Fn(&mut Review)) -> Vec<u8> {
    let mut review = match Payload::decode(&envelope.header, &envelope.payload) {
        Ok(Payload::Review(review)) => Some(review),
        _ => None,
    }
    .expect("the envelope is a review");
    edit(&mut review);
    let header = &envelope.header;
    sealed(
        &header.id,
        header.parent.as_deref(),
        header.stamp,
        &Payload::Review(review),
    )
}

/// The payload changed by `edit`, sealed with the envelope's own id, parent, and stamp.
fn edited(envelope: &Envelope, edit: impl Fn(&mut Payload)) -> Vec<u8> {
    let mut payload = Payload::decode(&envelope.header, &envelope.payload).expect("the payload decodes");
    edit(&mut payload);
    let header = &envelope.header;
    sealed(&header.id, header.parent.as_deref(), header.stamp, &payload)
}

#[test]
fn a_corrupt_review_stops_the_cold_page_before_it() {
    // WHY: a review that decodes but breaks a domain rule is as corrupt as bytes that do not decode.
    let cases: [(&str, Damage); 5] = [
        ("bytes that do not decode", unreadable_payload),
        ("a rating out of range", |envelope| rated(envelope, 5)),
        ("a rating past i32", |envelope| rated(envelope, i64::from(i32::MAX) + 1)),
        ("a stability that is not finite", |envelope| {
            reviewed(envelope, |review| review.stability = f64::INFINITY)
        }),
        ("a creation time past the timestamp range", |envelope| {
            reviewed(envelope, |review| review.created_at = i64::MAX)
        }),
    ];
    for (case, damage) in cases {
        let (writer, reader) = (replica(), replica());
        let written = write_deck(&writer);
        for _ in 0..3 {
            grade(&writer, &written.first);
        }
        apply_held(&reader, &whole_page(&writer, Lane::Hot));
        let middle = outbox(&writer)
            .into_iter()
            .filter(|entry| entry.envelope.header.kind == Kind::Reviews)
            .nth(1)
            .expect("three reviews are pending")
            .envelope
            .header
            .id;
        let (page, seq) = page_from(&writer, Lane::Cold, |envelope| envelope.header.id == middle, damage);

        let applied = apply_held(&reader, &page);

        assert_eq!(
            applied.hold,
            hold(Lane::Cold, seq, HoldReason::CorruptEnvelope),
            "{case}"
        );
        assert_eq!(seq, 2, "{case}");
        assert_eq!(cursor(&reader, Lane::Cold), 1, "{case}");
        assert_eq!(
            count(&reader, "SELECT COUNT(*) FROM reviews"),
            1,
            "{case}: only the review before it applied"
        );
    }
}

#[test]
fn a_corrupt_delete_applies_from_its_header_without_its_successor() {
    for is_damaged in [false, true] {
        let reader = replica();
        let dying = add_algorithm(&reader, "Dying");
        let lowest = add_algorithm(&reader, "Lowest");
        let successor = add_algorithm(&reader, "Successor");
        let template = add_template(&reader, "Basic");
        let deck = add_deck(&reader, &dying, &template, "Spanish");
        let remote = Uuid::now_v7();
        let delete = Envelope::decode(&sealed(
            &dying,
            None,
            stamp(remote, now_ms()),
            &Payload::Delete {
                kind: Kind::Algorithms,
                delete: Delete {
                    successor: Some(successor.clone()),
                },
            },
        ))
        .unwrap();
        let bytes = if is_damaged {
            unreadable_payload(&delete)
        } else {
            delete.encode().unwrap()
        };
        let page = Page {
            lane: Lane::Hot,
            entries: vec![PageEntry {
                seq: 1,
                sender: remote,
                sender_seq: 1,
                envelope: bytes,
            }],
            scanned_through: 1,
        };

        let applied = apply_held(&reader, &page);

        let case = format!("damaged: {is_damaged}");
        assert_eq!(applied.hold, None, "{case}");
        assert_eq!(cursor(&reader, Lane::Hot), 1, "{case}: the cursor passes the delete");
        assert_eq!(
            count(
                &reader,
                &format!("SELECT COUNT(*) FROM algorithms WHERE id = '{dying}'")
            ),
            0,
            "{case}"
        );
        let expected = if is_damaged { &lowest } else { &successor };
        assert_eq!(
            &get_deck(&reader, &deck).unwrap().unwrap().algorithm_id,
            expected,
            "{case}"
        );
    }
}

#[test]
fn a_corrupt_reset_applies_from_its_header() {
    let reader = replica();
    let algorithm = add_algorithm(&reader, "FSRS");
    let template = add_template(&reader, "Basic");
    let deck = add_deck(&reader, &algorithm, &template, "Spanish");
    let card = add_card(&reader, &deck, &template, "hola");
    grade(&reader, &card);
    let remote = Uuid::now_v7();
    let wall_ms = now_ms() + 60_000;
    let entry = card_entry_id(&reader, &card);
    let reset = Envelope::decode(&sealed(
        &card,
        Some(&entry),
        stamp(remote, wall_ms),
        &Payload::CardReset(CardReset { wall_ms: 1 }),
    ))
    .unwrap();
    let page = Page {
        lane: Lane::Hot,
        entries: vec![PageEntry {
            seq: 1,
            sender: remote,
            sender_seq: 1,
            envelope: unreadable_payload(&reset),
        }],
        scanned_through: 1,
    };

    let applied = apply_held(&reader, &page);

    assert_eq!(applied.hold, None);
    assert_eq!(cursor(&reader, Lane::Hot), 1);
    assert_eq!(
        count(&reader, "SELECT COUNT(*) FROM reviews"),
        0,
        "the reset cuts the earlier review"
    );
    assert_eq!(
        get_card(&reader, &card).unwrap().unwrap().state,
        0,
        "scheduling is blank"
    );
    let register = register(&reader, "cards", &card, "reset").expect("the reset register is written");
    assert_eq!(register.hlc, reset.header.stamp.hlc);
}

#[test]
fn an_unreadable_hot_entry_reports_why() {
    let cases: [(&str, Target, Damage, HoldReason); 11] = [
        (
            "unknown kind",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            |envelope| renamed(envelope, "decks", "dacks"),
            HoldReason::UpdateRequired,
        ),
        (
            "unknown group",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            |envelope| renamed(envelope, "title", "tytle"),
            HoldReason::UpdateRequired,
        ),
        (
            "group outside its kind",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            |envelope| renamed(envelope, "title", "reset"),
            HoldReason::UpdateRequired,
        ),
        (
            "newer schema",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            |envelope| at_schema(envelope, newer_schema()),
            HoldReason::UpdateRequired,
        ),
        (
            "a newer schema whose header carries a ref this app's group lacks",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            newer_schema_with_ref,
            HoldReason::UpdateRequired,
        ),
        (
            "a header key this app lacks",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            with_header_key,
            HoldReason::UpdateRequired,
        ),
        (
            "a payload key this app lacks, which comes only with a schema raise",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            with_payload_key,
            HoldReason::CorruptEnvelope,
        ),
        (
            "schema zero",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            |envelope| at_schema(envelope, 0),
            HoldReason::CorruptEnvelope,
        ),
        (
            "bytes that are not an envelope",
            |written| (Kind::Cards, written.first.clone(), "create"),
            garbage,
            HoldReason::CorruptEnvelope,
        ),
        (
            "a review in the hot lane",
            |written| (Kind::Cards, written.first.clone(), "create"),
            |envelope| {
                let review = Payload::Review(Review {
                    card_id: envelope.header.id.clone(),
                    rating: 3,
                    state: 2,
                    due_at: 1_727_000_000_000,
                    last_reviewed_at: None,
                    reviewed_at: 1_727_000_000_000,
                    stability: 1.0,
                    stability_fast: 0.0,
                    difficulty: 5.0,
                    scheduled_days: 1.0,
                    learning_steps: 0,
                    time: 1_000,
                    is_ignored: false,
                    created_at: 1_727_000_000_000,
                });
                sealed(&Uuid::now_v7().to_string(), None, envelope.header.stamp, &review)
            },
            HoldReason::CorruptEnvelope,
        ),
        (
            "a learning value that is not JSON",
            |written| (Kind::Decks, written.deck.clone(), "title"),
            |envelope| {
                let limits = Payload::LearningDailyLimits(SettingValue {
                    value: "{\"total\":".to_string(),
                });
                sealed("learning", None, envelope.header.stamp, &limits)
            },
            HoldReason::CorruptEnvelope,
        ),
    ];
    for (case, target, damage, reason) in cases {
        let (writer, reader) = (replica(), replica());
        let written = write_deck(&writer);
        let (kind, id, group) = target(&written);
        let (page, seq) = page_from(&writer, Lane::Hot, is_group(kind, &id, group), damage);

        let applied = apply_held(&reader, &page);

        assert_eq!(applied.hold, hold(Lane::Hot, seq, reason), "{case}");
        assert_eq!(cursor(&reader, Lane::Hot), seq - 1, "{case}");
    }
}

/// What a hot-lane case damages, and the entities `write_deck` made.
struct Ids {
    deck: String,
    entry: String,
    card: String,
    template: String,
    algorithm: String,
}

/// An envelope that names `id` in place of the picked one, at the picked one's stamp.
fn replaced(envelope: &Envelope, id: &str, parent: Option<&str>, payload: &Payload) -> Vec<u8> {
    sealed(id, parent, envelope.header.stamp, payload)
}

fn tags(json: &str) -> Payload {
    Payload::EntryTags(EntryTags { tags: json.to_string() })
}

fn scheduling(edit: impl Fn(&mut CardScheduling)) -> Payload {
    let mut scheduling = CardScheduling {
        state: 2,
        due_at: Some(1_900_000_000_000),
        stability: 5.5,
        stability_fast: 0.0,
        difficulty: 4.25,
        scheduled_days: 9.0,
        learning_steps: 0,
        reps: 1,
        lapses: 0,
        last_reviewed_at: Some(1_800_000_000_000),
    };
    edit(&mut scheduling);
    Payload::CardScheduling(scheduling)
}

#[test]
fn a_value_the_readers_refuse_holds_and_every_list_still_reads() {
    // WHY: applied, each of these is a row that fails every list read of its kind, or its trip to the renderer, and
    // the app could not repair it, since its own update reads the row first.
    type Case = (&'static str, Target, fn(&Ids, &Envelope) -> Vec<u8>);
    let at_rename: Target = |written| (Kind::Decks, written.deck.clone(), "title");
    let cases: [Case; 13] = [
        (
            "entry content that does not parse",
            |written| (Kind::Entries, written.first_entry.clone(), "create"),
            |_, envelope| {
                edited(envelope, |payload| match payload {
                    Payload::EntryCreate(create) => create.content = r#"{"front":7}"#.to_string(),
                    _ => panic!("the envelope is an entry create"),
                })
            },
        ),
        (
            "an entry content group that does not parse",
            at_rename,
            |ids, envelope| {
                let content = Payload::EntryContent(EntryContent {
                    content: "[1]".to_string(),
                    updated_at: Some(1_800_000_000_000),
                });
                replaced(envelope, &ids.entry, Some(&ids.deck), &content)
            },
        ),
        ("entry tags that are not JSON", at_rename, |ids, envelope| {
            replaced(envelope, &ids.entry, Some(&ids.deck), &tags("verbs"))
        }),
        ("entry tags that are not all strings", at_rename, |ids, envelope| {
            replaced(envelope, &ids.entry, Some(&ids.deck), &tags(r#"["verbs",7]"#))
        }),
        ("a scheduling state past i32", at_rename, |ids, envelope| {
            let payload = scheduling(|scheduling| scheduling.state = 9_000_000_000);
            replaced(envelope, &ids.card, Some(&ids.entry), &payload)
        }),
        (
            "a scheduled stability that is not finite",
            at_rename,
            |ids, envelope| {
                let payload = scheduling(|scheduling| scheduling.stability = f64::INFINITY);
                replaced(envelope, &ids.card, Some(&ids.entry), &payload)
            },
        ),
        ("a due time past the timestamp range", at_rename, |ids, envelope| {
            let payload = scheduling(|scheduling| scheduling.due_at = Some(i64::MAX));
            replaced(envelope, &ids.card, Some(&ids.entry), &payload)
        }),
        (
            "template create content that does not parse",
            |written| (Kind::Templates, written.template.clone(), "create"),
            |_, envelope| {
                edited(envelope, |payload| match payload {
                    Payload::TemplateCreate(create) => create.content = r#"{"fields":7}"#.to_string(),
                    _ => panic!("the envelope is a template create"),
                })
            },
        ),
        (
            "a template structure that does not parse",
            at_rename,
            |ids, envelope| {
                let structure = Payload::TemplateStructure(JsonContent {
                    content: r#"{"fields":7}"#.to_string(),
                    updated_at: Some(1_800_000_000_000),
                });
                replaced(envelope, &ids.template, None, &structure)
            },
        ),
        (
            "algorithm create content that does not parse",
            |written| (Kind::Algorithms, written.algorithm.clone(), "create"),
            |_, envelope| {
                edited(envelope, |payload| match payload {
                    Payload::AlgorithmCreate(create) => create.content = r#"{"retention":"high"}"#.to_string(),
                    _ => panic!("the envelope is an algorithm create"),
                })
            },
        ),
        ("algorithm content that does not parse", at_rename, |ids, envelope| {
            let content = Payload::AlgorithmContent(JsonContent {
                content: "{}".to_string(),
                updated_at: Some(1_800_000_000_000),
            });
            replaced(envelope, &ids.algorithm, None, &content)
        }),
        ("an update time past the timestamp range", at_rename, |_, envelope| {
            edited(envelope, |payload| match payload {
                Payload::DeckTitle(title) => title.updated_at = Some(i64::MAX),
                _ => panic!("the envelope is a deck title"),
            })
        }),
        (
            "a creation time past the timestamp range",
            |written| (Kind::Decks, written.deck.clone(), "create"),
            |_, envelope| {
                edited(envelope, |payload| match payload {
                    Payload::DeckCreate(create) => create.created_at = i64::MIN,
                    _ => panic!("the envelope is a deck create"),
                })
            },
        ),
    ];
    for (case, target, damage) in cases {
        let (writer, reader) = (replica(), replica());
        let written = write_deck(&writer);
        let ids = Ids {
            deck: written.deck.clone(),
            entry: written.first_entry.clone(),
            card: written.first.clone(),
            template: written.template.clone(),
            algorithm: written.algorithm.clone(),
        };
        let (kind, id, group) = target(&written);
        let (page, seq) = page_from(&writer, Lane::Hot, is_group(kind, &id, group), |envelope| {
            damage(&ids, envelope)
        });

        let applied = apply_held(&reader, &page);

        assert_eq!(
            applied.hold,
            hold(Lane::Hot, seq, HoldReason::CorruptEnvelope),
            "{case}"
        );
        assert_eq!(cursor(&reader, Lane::Hot), seq - 1, "{case}");
        let lists = [
            serde_json::to_value(get_algorithms(&reader).unwrap_or_else(|error| panic!("{case}: {error:?}"))),
            serde_json::to_value(get_templates(&reader).unwrap_or_else(|error| panic!("{case}: {error:?}"))),
            serde_json::to_value(get_decks(&reader).unwrap_or_else(|error| panic!("{case}: {error:?}"))),
            serde_json::to_value(
                get_cards(&reader, &written.deck, false).unwrap_or_else(|error| panic!("{case}: {error:?}")),
            ),
            serde_json::to_value(get_tags(&reader).unwrap_or_else(|error| panic!("{case}: {error:?}"))),
        ];
        for list in lists {
            list.unwrap_or_else(|error| panic!("{case}: a list serializes: {error}"));
        }
    }
}

#[test]
fn a_learning_value_this_app_refuses_holds_and_the_document_still_reads() {
    let cases: [(&str, Payload); 3] = [
        (
            "daily limits that pass their total",
            Payload::LearningDailyLimits(SettingValue {
                value: r#"{"total":10,"untouched":{"value":20,"counts":true}}"#.to_string(),
            }),
        ),
        (
            "a default algorithm that is not a UUID",
            Payload::LearningDefaultAlgorithm(DefaultAlgorithm {
                algorithm_id: "fsrs".to_string(),
            }),
        ),
        (
            "a typed-answer diff style this app does not know",
            Payload::LearningTypedAnswer(SettingValue {
                value: r#"{"diff":"letter"}"#.to_string(),
            }),
        ),
    ];
    for (case, payload) in cases {
        let reader = seeded_replica();
        let before = get_settings(&reader, SettingsName::Learning)
            .expect("learning reads")
            .expect("learning is seeded");
        let remote = Uuid::now_v7();
        let page = Page {
            lane: Lane::Hot,
            entries: vec![PageEntry {
                seq: 1,
                sender: remote,
                sender_seq: 1,
                envelope: sealed("learning", None, stamp(remote, now_ms()), &payload),
            }],
            scanned_through: 1,
        };

        let applied = apply_held(&reader, &page);

        assert_eq!(applied.hold, hold(Lane::Hot, 1, HoldReason::CorruptEnvelope), "{case}");
        assert_eq!(cursor(&reader, Lane::Hot), 0, "{case}");
        let after = get_settings(&reader, SettingsName::Learning)
            .unwrap_or_else(|error| panic!("{case}: learning reads: {error:?}"))
            .expect("learning is seeded");
        assert_eq!(after.content, before.content, "{case}");
        get_todays_review_totals(&reader).unwrap_or_else(|error| panic!("{case}: totals read: {error:?}"));
    }
}

/// The envelope with its payload changed by `edit` and its header kept, as no honest writer seals it.
fn contradicted(envelope: &Envelope, edit: impl Fn(&mut Payload)) -> Vec<u8> {
    let mut payload = Payload::decode(&envelope.header, &envelope.payload).expect("the payload decodes");
    edit(&mut payload);
    Envelope {
        header: envelope.header.clone(),
        payload: payload.encode().expect("the payload encodes"),
    }
    .encode()
    .expect("envelope encodes")
}

#[test]
fn a_payload_that_names_other_rows_than_its_header_holds() {
    // WHY: apply checks the header's parent and refs but writes the payload's ids; applied, these would fail a foreign
    // key on every pull, with no hold naming the seq to drop.
    let cases: [(&str, Target, Damage); 3] = [
        (
            "an entry create in another deck",
            |written| (Kind::Entries, written.second_entry.clone(), "create"),
            |envelope| {
                contradicted(envelope, |payload| {
                    if let Payload::EntryCreate(create) = payload {
                        create.deck_id = Uuid::now_v7().to_string();
                    }
                })
            },
        ),
        (
            "an entry create of another template",
            |written| (Kind::Entries, written.second_entry.clone(), "create"),
            |envelope| {
                contradicted(envelope, |payload| {
                    if let Payload::EntryCreate(create) = payload {
                        create.template_id = Uuid::now_v7().to_string();
                    }
                })
            },
        ),
        (
            "a card create under another entry",
            |written| (Kind::Cards, written.second.clone(), "create"),
            |envelope| {
                contradicted(envelope, |payload| {
                    if let Payload::CardCreate(create) = payload {
                        create.entry_id = Uuid::now_v7().to_string();
                    }
                })
            },
        ),
    ];
    for (case, target, damage) in cases {
        let (writer, reader) = (replica(), replica());
        let written = write_deck(&writer);
        let (kind, id, group) = target(&written);
        let (page, seq) = page_from(&writer, Lane::Hot, is_group(kind, &id, group), damage);

        let applied = apply_held(&reader, &page);

        assert_eq!(
            applied.hold,
            hold(Lane::Hot, seq, HoldReason::CorruptEnvelope),
            "{case}"
        );
        assert!(
            get_card(&reader, &written.first).unwrap().is_some(),
            "{case}: the card before it applied"
        );
        assert!(get_card(&reader, &written.second).unwrap().is_none(), "{case}");
    }

    let (writer, reader) = (replica(), replica());
    let written = write_deck(&writer);
    grade(&writer, &written.first);
    apply_held(&reader, &whole_page(&writer, Lane::Hot));
    let (page, seq) = page_from(
        &writer,
        Lane::Cold,
        |envelope| envelope.header.kind == Kind::Reviews,
        |envelope| {
            contradicted(envelope, |payload| {
                if let Payload::Review(review) = payload {
                    review.card_id = Uuid::now_v7().to_string();
                }
            })
        },
    );

    let applied = apply_held(&reader, &page);

    assert_eq!(
        applied.hold,
        hold(Lane::Cold, seq, HoldReason::CorruptEnvelope),
        "a review of another card"
    );
    assert_eq!(count(&reader, "SELECT COUNT(*) FROM reviews"), 0);
}

#[test]
fn a_learning_group_under_another_documents_id_holds() {
    let reader = seeded_replica();
    let patched = format!(
        "SELECT COUNT(*) FROM settings WHERE name = 'interface' AND content LIKE '%{SEED_ALGORITHM_SIMPLE_ID}%'"
    );
    assert_eq!(
        count(&reader, "SELECT COUNT(*) FROM settings WHERE name = 'interface'"),
        1
    );
    let remote = Uuid::now_v7();
    // WHY: a value the learning document accepts, naming an algorithm the file holds, so only the id is wrong.
    let payload = Payload::LearningDefaultAlgorithm(DefaultAlgorithm {
        algorithm_id: SEED_ALGORITHM_SIMPLE_ID.to_string(),
    });
    let page = Page {
        lane: Lane::Hot,
        entries: vec![PageEntry {
            seq: 1,
            sender: remote,
            sender_seq: 1,
            envelope: sealed("interface", None, stamp(remote, now_ms()), &payload),
        }],
        scanned_through: 1,
    };

    let applied = apply_held(&reader, &page);

    assert_eq!(applied.hold, hold(Lane::Hot, 1, HoldReason::CorruptEnvelope));
    assert_eq!(count(&reader, &patched), 0, "the device-local document is untouched");
}

#[test]
fn a_delete_at_a_newer_schema_holds_instead_of_applying() {
    let reader = replica();
    let algorithm = add_algorithm(&reader, "Kept");
    let remote = Uuid::now_v7();
    let delete = Envelope::decode(&sealed(
        &algorithm,
        None,
        stamp(remote, now_ms()),
        &Payload::Delete {
            kind: Kind::Algorithms,
            delete: Delete { successor: None },
        },
    ))
    .unwrap();
    let page = Page {
        lane: Lane::Hot,
        entries: vec![PageEntry {
            seq: 4,
            sender: remote,
            sender_seq: 1,
            envelope: at_schema(&delete, newer_schema()),
        }],
        scanned_through: 4,
    };

    let applied = apply_held(&reader, &page);

    assert_eq!(applied.hold, hold(Lane::Hot, 4, HoldReason::UpdateRequired));
    assert_eq!(cursor(&reader, Lane::Hot), 3);
    assert_eq!(
        count(
            &reader,
            &format!("SELECT COUNT(*) FROM algorithms WHERE id = '{algorithm}'")
        ),
        1,
        "an app that does not know a schema decodes nothing, not even a delete"
    );
}

#[test]
fn a_snapshot_page_stops_at_an_unreadable_entry_and_leaves_the_cursors() {
    let cases: [(&str, Damage, HoldReason); 3] = [
        ("corrupt card create", unreadable_payload, HoldReason::CorruptEnvelope),
        (
            "a header key this app lacks",
            with_header_key,
            HoldReason::UpdateRequired,
        ),
        (
            "unknown kind",
            |envelope| renamed(envelope, "cards", "carts"),
            HoldReason::UpdateRequired,
        ),
    ];
    for (case, damage, reason) in cases {
        let (writer, reader) = (replica(), replica());
        let written = write_deck(&writer);
        let (page, seq) = page_from(
            &writer,
            Lane::Hot,
            is_group(Kind::Cards, &written.first, "create"),
            damage,
        );

        let applied = apply_snapshot_page(&reader, Lane::Hot, &page.entries, &starter()).expect("page applies");

        assert_eq!(applied.hold, hold(Lane::Hot, seq, reason), "{case}");
        assert!(
            get_deck(&reader, &written.deck).unwrap().is_some(),
            "{case}: entries before it applied"
        );
        assert!(get_card(&reader, &written.first).unwrap().is_none(), "{case}");
        assert!(
            get_card(&reader, &written.second).unwrap().is_none(),
            "{case}: nothing after it applied"
        );
        assert_eq!(
            (cursor(&reader, Lane::Hot), cursor(&reader, Lane::Cold)),
            (0, 0),
            "{case}"
        );
    }
}

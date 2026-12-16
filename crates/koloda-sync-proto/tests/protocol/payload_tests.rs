use ciborium::Value;
use koloda_sync_proto::envelope::{EnvelopeError, Header, Refs};
use koloda_sync_proto::payload::{
    attachment_ids_in, reseal, seal, CardScheduling, Delete, EntryContent, Payload, PayloadError,
};
use koloda_sync_proto::registry::{Group, Kind, RegistryError, FIRST_SCHEMA};

use crate::samples::{
    entry_content_text, samples, scheduling, seal_for, ATTACHMENT_A, ATTACHMENT_B, CARD_ID, DECK_ID, ENTRY_ID,
    TEMPLATE_ID,
};

#[test]
fn every_group_and_delete_has_a_sample() {
    // WHY: each sample is a golden fixture (`fixtures_tests.rs`), so a group added without one has no pinned bytes.
    let name = |kind: Kind, group: &str, schema: u32| match schema {
        FIRST_SCHEMA => format!("{}.{group}", kind.as_wire()),
        schema => format!("{}.{group}@{schema}", kind.as_wire()),
    };
    let mut expected: Vec<String> = Kind::ALL
        .into_iter()
        .flat_map(|kind| {
            let spec = kind.spec();
            (FIRST_SCHEMA..=spec.schema).flat_map(move |schema| {
                spec.groups
                    .iter()
                    .filter(move |group| group.since <= schema)
                    .map(move |group| name(kind, group.group.as_wire(), schema))
                    .chain(spec.has_tombstones.then(|| name(kind, "delete", schema)))
            })
        })
        .collect();
    let mut names: Vec<String> = samples().iter().map(|sample| sample.name.to_string()).collect();
    expected.sort();
    names.sort();
    assert_eq!(names, expected);
}

#[test]
fn a_payload_that_does_not_survive_the_round_trip_fails_the_seal() {
    let lossy = Payload::CardScheduling(CardScheduling {
        stability: f64::NAN,
        ..scheduling()
    });
    assert!(matches!(
        seal(seal_for(CARD_ID, Some(ENTRY_ID)), &lossy),
        Err(PayloadError::RoundTripMismatch { .. })
    ));
}

#[test]
fn header_parent_and_refs_come_from_the_payload() {
    let create = samples()
        .into_iter()
        .find(|sample| sample.name == "entries.create")
        .unwrap();
    let header = seal(create.seal, &create.payload).unwrap().envelope.header;
    assert_eq!(header.parent.as_deref(), Some(DECK_ID));
    assert_eq!(
        header.refs,
        Refs {
            algorithm_id: None,
            template_id: Some(TEMPLATE_ID.to_string()),
            attachment_ids: vec![ATTACHMENT_B.to_string(), ATTACHMENT_A.to_string()],
        },
        "the header carries the content's attachment links, sorted"
    );

    let content = Payload::EntryContent(EntryContent {
        content: entry_content_text(),
        updated_at: None,
    });
    let header = seal(seal_for(ENTRY_ID, Some(DECK_ID)), &content)
        .unwrap()
        .envelope
        .header;
    assert_eq!(
        header.parent.as_deref(),
        Some(DECK_ID),
        "entry updates take the deck from the caller"
    );
    assert_eq!(
        seal(seal_for(ENTRY_ID, None), &content),
        Err(PayloadError::Envelope(EnvelopeError::MissingParent {
            kind: Kind::Entries
        }))
    );

    let card = samples()
        .into_iter()
        .find(|sample| sample.name == "cards.create")
        .unwrap();
    let header = seal(card.seal, &card.payload).unwrap().envelope.header;
    assert_eq!(header.parent.as_deref(), Some(ENTRY_ID), "a card hangs under its entry");
    assert_eq!(
        header.refs,
        Refs::default(),
        "a card names no template and links no attachment"
    );
}

#[test]
fn seal_rejects_a_parent_or_successor_the_payload_contradicts() {
    let review = samples()
        .into_iter()
        .find(|sample| sample.name == "reviews.row")
        .unwrap();
    assert_eq!(
        seal(
            seal_for("01920000-0000-7000-8000-000000000005", Some("other-card")),
            &review.payload
        ),
        Err(PayloadError::ParentMismatch {
            given: "other-card".to_string(),
            payload: CARD_ID.to_string(),
        })
    );

    let deck_delete_with_successor = Payload::Delete {
        kind: Kind::Decks,
        delete: Delete {
            successor: Some("deck-2".to_string()),
        },
    };
    assert_eq!(
        seal(seal_for(DECK_ID, None), &deck_delete_with_successor),
        Err(PayloadError::SuccessorNotAllowed { kind: Kind::Decks })
    );
}

fn sealed_header(name: &str) -> Header {
    let sample = samples()
        .into_iter()
        .find(|sample| sample.name == name)
        .expect("a sample of that name");
    seal(sample.seal, &sample.payload)
        .expect("the sample seals")
        .envelope
        .header
}

fn cbor(entries: Vec<(&str, Value)>) -> Vec<u8> {
    let map = entries
        .into_iter()
        .map(|(key, value)| (Value::Text(key.to_string()), value))
        .collect();
    let mut bytes = Vec::new();
    ciborium::into_writer(&Value::Map(map), &mut bytes).expect("payload encodes");
    bytes
}

#[test]
fn a_payload_sealing_never_writes_does_not_decode() {
    let non_canonical = Err(PayloadError::Envelope(EnvelopeError::NonCanonical {
        reason: "the payload is not in its one encoding",
    }));
    let content = || Value::Text("{}".to_string());
    let updated_at = || Value::Integer(1_727_000_000_000_i64.into());
    let mut trailing = cbor(vec![("content", content()), ("updated_at", updated_at())]);
    trailing.push(0);

    let cases = [
        (
            "an optional key left out",
            "entries.content",
            cbor(vec![("content", content())]),
            non_canonical.clone(),
        ),
        (
            "keys out of order",
            "entries.content",
            cbor(vec![("updated_at", updated_at()), ("content", content())]),
            non_canonical.clone(),
        ),
        ("a trailing byte", "entries.content", trailing, non_canonical.clone()),
        (
            "an explicit null successor",
            "algorithms.delete",
            cbor(vec![("successor", Value::Null)]),
            non_canonical.clone(),
        ),
        (
            "a successor on a card delete",
            "cards.delete",
            cbor(vec![("successor", Value::Text("x".to_string()))]),
            Err(PayloadError::SuccessorNotAllowed { kind: Kind::Cards }),
        ),
    ];
    for (case, name, bytes, expected) in cases {
        assert_eq!(Payload::decode(&sealed_header(name), &bytes), expected, "{case}");
    }

    let canonical = cbor(vec![("content", content()), ("updated_at", updated_at())]);
    assert!(
        Payload::decode(&sealed_header("entries.content"), &canonical).is_ok(),
        "the same payload in its one encoding decodes"
    );
}

#[test]
fn a_payload_of_an_unknown_schema_is_not_decoded() {
    let sample = samples()
        .into_iter()
        .find(|sample| sample.name == "decks.title")
        .unwrap();
    let mut envelope = seal(sample.seal, &sample.payload).unwrap().envelope;
    let newer = Kind::Decks.spec().schema + 1;
    envelope.header.schema = newer;
    assert_eq!(
        Payload::decode(&envelope.header, &envelope.payload),
        Err(PayloadError::UnknownSchema {
            kind: Kind::Decks,
            schema: newer,
        })
    );
    envelope.header.schema = 0;
    assert_eq!(
        Payload::decode(&envelope.header, &envelope.payload),
        Err(PayloadError::UnknownSchema {
            kind: Kind::Decks,
            schema: 0,
        }),
        "no schema comes before the first"
    );
}

#[test]
fn a_group_cannot_be_sealed_at_a_schema_before_it_existed() {
    let parent = samples()
        .into_iter()
        .find(|sample| sample.name == "decks.parent@2")
        .unwrap();
    let at_first = seal_for(DECK_ID, None);
    assert_eq!(
        seal(at_first, &parent.payload).map(|_| ()),
        Err(PayloadError::Envelope(EnvelopeError::Registry(
            RegistryError::GroupNotInSchema {
                kind: Kind::Decks,
                group: Group::Parent,
                schema: FIRST_SCHEMA,
            }
        )))
    );
}

#[test]
fn reseal_moves_a_write_to_another_schema_and_keeps_the_rest() {
    let title = samples()
        .into_iter()
        .find(|sample| sample.name == "decks.title")
        .unwrap();
    let first = seal(title.seal, &title.payload).unwrap();

    let second = reseal(&first.bytes, 2).unwrap();

    assert_eq!(second.envelope.header.schema, 2);
    assert_eq!(
        Header {
            schema: FIRST_SCHEMA,
            ..second.envelope.header.clone()
        },
        first.envelope.header,
        "only the schema changes"
    );
    assert_eq!(second.envelope.payload, first.envelope.payload);

    let parent = samples()
        .into_iter()
        .find(|sample| sample.name == "decks.parent@2")
        .unwrap();
    let sealed = seal(parent.seal, &parent.payload).unwrap();
    assert!(
        reseal(&sealed.bytes, FIRST_SCHEMA).is_err(),
        "a group cannot move to a schema before it existed"
    );
}

#[test]
fn attachment_links_are_found_only_as_whole_lowercase_ids() {
    let id = ATTACHMENT_A;
    let cases = [
        ("no links".to_string(), vec![]),
        (format!("![x](attachment:{id})"), vec![id]),
        (
            format!(r#"{{"f":{{"text":"![x](attachment:{id}) ![y](attachment:{id})"}}}}"#),
            vec![id],
        ),
        (format!("attachment:{}", "a".repeat(63)), vec![]),
        (format!("attachment:{id}a"), vec![]),
        (format!("attachment:{}", id.to_uppercase()), vec![]),
        (
            format!("attachment:{ATTACHMENT_B} attachment:{id}"),
            vec![ATTACHMENT_B, id],
        ),
        (
            format!("attachment:{id} attachment:{ATTACHMENT_B} attachment:{id}"),
            vec![ATTACHMENT_B, id],
        ),
    ];
    for (content, expected) in cases {
        assert_eq!(attachment_ids_in(&content), expected, "{content}");
    }
}

use axum::http::StatusCode;
use koloda_sync_proto::envelope::{Header, Refs};
use koloda_sync_proto::registry::{Group, Kind};
use koloda_sync_proto::transport::{ErrorCode, HeldReason, Outcome};
use uuid::Uuid;

use crate::common::{card_create, child, entry_create, outcomes, stamp, write, Harness};

const ALGORITHM: &str = "algorithm-a";
const TEMPLATE: &str = "template-a";
const DECK: &str = "deck-a";
const OTHER_DECK: &str = "deck-b";
const ENTRY: &str = "entry-a";
const CARD: &str = "card-a";
const ATTACHMENT: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const HELD_SCHEMA: Outcome = Outcome::Held {
    reason: HeldReason::Schema,
};
const HELD_DEPENDENCY: Outcome = Outcome::Held {
    reason: HeldReason::Dependency,
};

fn create(kind: Kind, id: &str) -> Header {
    write(kind, id, Group::Create, stamp(0, 0, 1))
}

fn with_refs(header: Header, algorithm: Option<&str>, template: Option<&str>) -> Header {
    Header {
        refs: Refs {
            algorithm_id: algorithm.map(str::to_string),
            template_id: template.map(str::to_string),
            ..Refs::default()
        },
        ..header
    }
}

fn at_schema(header: Header, schema: u32) -> Header {
    Header { schema, ..header }
}

#[tokio::test]
async fn an_envelope_must_name_entities_the_space_holds() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    harness
        .push(
            &home,
            vec![
                (1, create(Kind::Algorithms, ALGORITHM)),
                (2, create(Kind::Templates, TEMPLATE)),
                (3, create(Kind::Decks, DECK)),
                (4, create(Kind::Decks, OTHER_DECK)),
                (5, entry_create(ENTRY, DECK, TEMPLATE, stamp(0, 0, 1))),
            ],
        )
        .await
        .ok();
    let later = stamp(1, 0, 1);
    let mut attachment_entry = entry_create("entry-image", DECK, TEMPLATE, later);
    attachment_entry.refs.attachment_ids = vec![ATTACHMENT.to_string()];
    let cases = [
        (
            "an entry under a deck with no create",
            entry_create("entry-x", "deck-missing", TEMPLATE, later),
            Outcome::Existence,
        ),
        (
            "a card under an entry with no create",
            card_create("card-x", "entry-missing", later),
            Outcome::Existence,
        ),
        (
            "a review of a card with no create",
            child(Kind::Reviews, "review-x", "card-missing", Group::Row, later),
            Outcome::Existence,
        ),
        (
            "an update of a deck with no create",
            write(Kind::Decks, "deck-missing", Group::Title, later),
            Outcome::Existence,
        ),
        (
            "an entry update naming another deck than its create",
            child(Kind::Entries, ENTRY, OTHER_DECK, Group::Content, later),
            Outcome::Existence,
        ),
        (
            "a second entry create under another deck",
            entry_create(ENTRY, OTHER_DECK, TEMPLATE, later),
            Outcome::Existence,
        ),
        (
            "an entry naming a template with no create",
            entry_create("entry-y", DECK, "template-missing", later),
            Outcome::Existence,
        ),
        (
            "a deck pointer to an algorithm with no create",
            with_refs(
                write(Kind::Decks, DECK, Group::Algorithm, later),
                Some("algorithm-missing"),
                None,
            ),
            Outcome::Existence,
        ),
        (
            "a learning default naming a template with no create",
            with_refs(
                write(Kind::SettingsLearning, "learning", Group::DefaultsTemplate, later),
                None,
                Some("template-missing"),
            ),
            Outcome::Existence,
        ),
        (
            "a learning value, which has no create",
            write(Kind::SettingsLearning, "learning", Group::DailyLimits, later),
            Outcome::Applied,
        ),
        (
            "an entry linking an attachment the server never saw",
            attachment_entry,
            Outcome::Applied,
        ),
        (
            "a deck pointer to a live algorithm",
            with_refs(write(Kind::Decks, DECK, Group::Algorithm, later), Some(ALGORITHM), None),
            Outcome::Applied,
        ),
        (
            "an entry update under its own deck",
            child(Kind::Entries, ENTRY, DECK, Group::Content, later),
            Outcome::Applied,
        ),
        (
            "a card under a live entry",
            card_create(CARD, ENTRY, later),
            Outcome::Applied,
        ),
        (
            "a card update naming another entry than its create",
            child(Kind::Cards, CARD, "entry-image", Group::Scheduling, later),
            Outcome::Existence,
        ),
    ];
    for (seq, (name, header, expected)) in (6..).zip(cases) {
        let reply = harness.push(&home, vec![(seq, header)]).await;

        assert_eq!(outcomes(reply.ok()), vec![(seq, expected, false)], "{name}");
    }
}

#[tokio::test]
async fn a_parent_created_earlier_in_the_same_batch_counts() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;

    let reply = harness
        .push(
            &home,
            vec![
                (1, create(Kind::Templates, TEMPLATE)),
                (2, create(Kind::Decks, DECK)),
                (3, entry_create(ENTRY, DECK, TEMPLATE, stamp(0, 0, 1))),
                (4, card_create(CARD, ENTRY, stamp(0, 0, 1))),
                (5, child(Kind::Reviews, "review-a", CARD, Group::Row, stamp(1, 0, 1))),
            ],
        )
        .await;

    assert_eq!(
        outcomes(reply.ok()),
        (1..=5).map(|seq| (seq, Outcome::Applied, false)).collect::<Vec<_>>()
    );
}

#[tokio::test]
async fn write_schema_holds_older_writes_and_refuses_newer_ones() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    harness
        .server
        .set_write_schema(Uuid::from_bytes(home.space_id), Kind::Decks, 2)
        .expect("raise the deck write schema");

    let older = harness.push(&home, vec![(1, create(Kind::Decks, DECK))]).await;
    let newer = harness
        .push(
            &home,
            vec![
                (2, create(Kind::Templates, TEMPLATE)),
                (3, at_schema(create(Kind::Decks, OTHER_DECK), 3)),
            ],
        )
        .await;
    let current = harness
        .push(&home, vec![(2, at_schema(create(Kind::Decks, OTHER_DECK), 2))])
        .await;

    assert_eq!(
        outcomes(older.ok()),
        vec![(1, HELD_SCHEMA, false)],
        "holding consumes the seq"
    );
    assert_eq!(newer.error(), (StatusCode::CONFLICT, ErrorCode::SchemaReadOnly));
    assert_eq!(
        outcomes(current.ok()),
        vec![(2, Outcome::Applied, false)],
        "the refused push consumed nothing"
    );
}

#[tokio::test]
async fn a_held_create_holds_what_its_sender_builds_on_it_until_it_lands() {
    let harness = Harness::new();
    let home = harness.create_space("Home").await;
    let phone = harness.pair(&home, "Phone").await;
    let space = Uuid::from_bytes(home.space_id);
    harness
        .push(&home, vec![(1, create(Kind::Templates, TEMPLATE))])
        .await
        .ok();
    for kind in [Kind::Decks, Kind::Algorithms] {
        harness
            .server
            .set_write_schema(space, kind, 2)
            .expect("raise the write schema");
    }
    let later = stamp(1, 0, 1);

    let held = harness
        .push(
            &home,
            vec![
                (2, create(Kind::Decks, DECK)),
                (3, entry_create(ENTRY, DECK, TEMPLATE, later)),
                (4, child(Kind::Entries, ENTRY, DECK, Group::Content, later)),
                (5, create(Kind::Algorithms, ALGORITHM)),
                (
                    6,
                    with_refs(
                        write(Kind::SettingsLearning, "learning", Group::DefaultsAlgorithm, later),
                        Some(ALGORITHM),
                        None,
                    ),
                ),
            ],
        )
        .await;
    let other_sender = harness
        .push(&phone, vec![(1, entry_create("entry-phone", DECK, TEMPLATE, later))])
        .await;
    // The schema clears; the device regenerates its held writes at the tail.
    let regenerated = harness
        .push(
            &home,
            vec![
                (7, at_schema(create(Kind::Decks, DECK), 2)),
                (8, entry_create(ENTRY, DECK, TEMPLATE, later)),
                (9, child(Kind::Entries, ENTRY, DECK, Group::Content, later)),
            ],
        )
        .await;

    assert_eq!(
        outcomes(held.ok()),
        vec![
            (2, HELD_SCHEMA, false),
            (3, HELD_DEPENDENCY, false),
            (4, HELD_DEPENDENCY, false),
            (5, HELD_SCHEMA, false),
            (6, HELD_DEPENDENCY, false),
        ],
        "a child, an update, and a pointer naming a held create are held"
    );
    assert_eq!(
        outcomes(other_sender.ok()),
        vec![(1, Outcome::Existence, false)],
        "holds are per sender"
    );
    assert_eq!(
        outcomes(regenerated.ok()),
        (7..=9).map(|seq| (seq, Outcome::Applied, false)).collect::<Vec<_>>(),
        "a landed create releases what was held on it, its own held create included"
    );
}

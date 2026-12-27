//! Re-attaching a detached or revoked file to its space (`crates/koloda-sync-proto/PROTOCOL.md` §Re-attach).

use koloda::domain::cards::ResetCardProgressData;
use koloda::domain::decks::DeleteDeckData;
use koloda::domain::entries::UpdateEntriesTagsData;
use koloda::repo::cards::reset_card_progress;
use koloda::repo::decks::delete_deck;
use koloda::repo::entries::update_entries_tags;
use koloda::repo::sync::join::JoinMode;
use koloda_sync::error::SyncError;
use koloda_sync::transport::Method;
use koloda_sync_proto::registry::Kind;
use koloda_sync_proto::transport::{PullPage, Push, PushItem, PushReply};
use uuid::Uuid;

use crate::common::{proxy_page, set_clock_ahead, Device, Fault, Space, SERVER_URL};
use crate::fixtures::{links, lose_token, seed_settings, Library};

const DAY_MS: u64 = 24 * 60 * 60 * 1000;

fn device_id(device: &Device) -> Uuid {
    device.state().expect("the device is enrolled").device_id
}

fn opens(device: &Device) -> usize {
    device
        .transport
        .sent()
        .iter()
        .filter(|request| request.method == Method::Post && request.url.ends_with("/bootstrap"))
        .count()
}

/// A creator and a joiner that both hold a synced library and a second deck.
struct Pair {
    space: Space,
    b: Device,
    library: Library,
    doomed: String,
}

fn pair() -> Pair {
    let space = Space::new();
    let library = space.device.library();
    let doomed = space.device.add_deck(&library.algorithm, &library.template, "Doomed");
    space.device.engine.sync_now().expect("A syncs");
    let b = space.server.join(&space.device);
    b.engine.sync_now().expect("B syncs");
    Pair {
        space,
        b,
        library,
        doomed,
    }
}

fn reattach(pair: &Pair) {
    let code = pair.b.engine.issue_pairing(None).expect("B issues a code").code;
    let joined = pair
        .space
        .device
        .engine
        .join(SERVER_URL, &code, "Laptop", seed_settings())
        .expect("A re-attaches");
    assert_eq!(joined.mode, JoinMode::Reattach);
}

#[test]
fn a_copy_without_its_token_leaves_and_joins_again_beside_the_device_it_came_from() {
    let space = Space::new();
    let old = &space.device;
    let library = old.library();
    old.engine.sync_now().expect("the old phone syncs");
    let new = space.server.copy(old);
    lose_token(&new);
    old.update_deck(
        &library.deck,
        "From the old phone",
        &library.algorithm,
        &library.template,
    );
    let card = new.add_card(&library.deck, &library.template, "from the new phone");

    new.engine.detach().expect("the new phone leaves");
    old.engine.sync_now().expect("the old phone keeps its access");
    let code = old.engine.issue_pairing(None).expect("a code").code;
    new.engine
        .join(SERVER_URL, &code, "New phone", seed_settings())
        .expect("the new phone joins");
    new.engine.sync_now().expect("the new phone syncs");
    old.engine.sync_now().expect("the old phone syncs");

    assert_ne!(device_id(old), device_id(&new), "each phone is a device of its own");
    assert!(old.has_card(&card));
    let deck = new.deck(&library.deck).expect("the deck exists");
    assert_eq!(deck.title, "From the old phone");
}

fn title(device: &Device, pair: &Pair) -> String {
    device.deck(&pair.library.deck).expect("the deck exists").title
}

fn rename(device: &Device, pair: &Pair, title: &str) {
    device.update_deck(
        &pair.library.deck,
        title,
        &pair.library.algorithm,
        &pair.library.template,
    );
}

/// Syncs A and then B, twice, so that each holds what the other sent.
fn sync_both(pair: &Pair) {
    for _ in 0..2 {
        pair.space.device.engine.sync_now().expect("A syncs");
        pair.b.engine.sync_now().expect("B syncs");
    }
}

/// B deletes the doomed deck and passes the tombstone with every device in `passing`; the raw client, which never
/// pulls, is backdated; then a pass collects the tombstone.
fn delete_and_collect(pair: &Pair, passing: &[&Device]) {
    delete_deck(
        &pair.b.db,
        DeleteDeckData {
            id: pair.doomed.clone(),
        },
    )
    .expect("B deletes the deck");
    for device in std::iter::once(&pair.b).chain(passing.iter().copied()) {
        device.engine.sync_now().expect("the device pulls the tombstone");
        device.engine.sync_now().expect("the device passes it");
    }
    pair.space
        .server
        .backdate(Uuid::from_bytes(pair.space.raw.device_id), 91 * DAY_MS);
    pair.space.server.server().collect_garbage().expect("a collection pass");
    let (status, _) = pair.space.server.call::<PullPage>(
        Method::Get,
        &format!("/v1/spaces/{}/pull?lane=hot&after=0", pair.space.space_id()),
        &pair.b.token(),
    );
    assert_eq!(status, 409, "the pass collected the tombstone");
}

/// Detaches the creator's file in some way.
type Leave = fn(&Pair);

#[test]
fn a_detached_or_revoked_file_re_attaches_with_its_pending_writes() {
    let cases: [(&str, Leave); 2] = [
        ("detached itself", |pair| {
            pair.space.device.engine.detach().expect("A detaches");
        }),
        ("revoked by another device", |pair| {
            pair.b
                .engine
                .revoke_device(device_id(&pair.space.device))
                .expect("B revokes A");
            let result = pair.space.device.engine.sync_now();
            assert!(matches!(result, Err(SyncError::Revoked)), "{result:?}");
        }),
    ];

    for (name, leave) in cases {
        let pair = pair();
        let a = &pair.space.device;
        let old = device_id(a);
        leave(&pair);
        a.update_deck(
            &pair.library.deck,
            "Renamed",
            &pair.library.algorithm,
            &pair.library.template,
        );
        let card = pair.b.add_card(&pair.library.deck, &pair.library.template, "from B");
        pair.b.engine.sync_now().expect("B syncs");

        reattach(&pair);
        a.engine.sync_now().expect("A syncs");
        pair.b.engine.sync_now().expect("B syncs");

        assert_ne!(device_id(a), old, "{name}: a new device id");
        assert_eq!(
            pair.b.deck(&pair.library.deck).map(|deck| deck.title),
            Some("Renamed".to_string()),
            "{name}: the edit made while detached reaches the space"
        );
        assert!(a.has_card(&card), "{name}: the other device's write reaches the file");
        assert_eq!(opens(a), 0, "{name}: no re-bootstrap");
    }
}

#[test]
fn a_cohort_the_old_id_partly_pushed_keeps_its_stamp_under_the_new_id() {
    let pair = pair();
    let a = &pair.space.device;
    let deck = a.add_deck(&pair.library.algorithm, &pair.library.template, "Spanish");
    let rows = a.outbox();
    assert_eq!(rows.len(), 3, "a deck's create and its two pointers share a commit");
    let stamp = rows[0].envelope.header.stamp;
    let first_seq = u64::try_from(a.count("SELECT MIN(sender_seq) FROM sync_outbox")).expect("seq fits");
    // The old id's push consumed only the create, as a push cut short after its first item would leave it.
    let (status, reply) = pair.space.server.post::<_, PushReply>(
        &format!("/v1/spaces/{}/push", pair.space.space_id()),
        Some(&a.token()),
        &Push {
            items: vec![PushItem {
                sender_seq: first_seq,
                envelope: rows[0].envelope.encode().expect("envelope encodes"),
            }],
        },
    );
    assert_eq!(status, 200, "{:?}", reply.error);
    a.engine.detach().expect("A detaches");

    reattach(&pair);

    let rows = a.outbox();
    assert_eq!(rows.len(), 2, "the accepted create is settled");
    assert!(
        rows.iter().all(|row| row.envelope.header.stamp == stamp),
        "the rest keeps the cohort's stamp"
    );
    a.engine.sync_now().expect("A syncs");
    pair.b.engine.sync_now().expect("B syncs");
    assert!(pair.b.deck(&deck).is_some());
}

#[test]
fn a_file_past_a_collected_tombstone_re_attaches_without_a_re_bootstrap() {
    let pair = pair();
    let a = &pair.space.device;
    delete_and_collect(&pair, &[a]);
    a.engine.detach().expect("A detaches");
    a.update_deck(
        &pair.library.deck,
        "Renamed",
        &pair.library.algorithm,
        &pair.library.template,
    );

    reattach(&pair);
    a.engine.sync_now().expect("A syncs");
    pair.b.engine.sync_now().expect("B syncs");

    assert_eq!(
        opens(a),
        0,
        "its own cursor is past the horizon, though its new record's is not"
    );
    assert_eq!(
        pair.b.deck(&pair.library.deck).map(|deck| deck.title),
        Some("Renamed".to_string())
    );
}

#[test]
fn a_file_below_the_horizon_re_attaches_through_a_re_bootstrap() {
    let pair = pair();
    let a = &pair.space.device;
    a.engine.detach().expect("A detaches");
    delete_and_collect(&pair, &[]);
    let created = a.add_deck(&pair.library.algorithm, &pair.library.template, "Created while away");

    reattach(&pair);
    a.engine.sync_now().expect("A syncs");
    pair.b.engine.sync_now().expect("B syncs");

    assert_eq!(opens(a), 1, "it re-bootstraps");
    assert!(a.deck(&pair.doomed).is_none(), "it loses what the space deleted");
    assert!(pair.b.deck(&created).is_some(), "its own create reaches the space");
}

#[test]
fn a_re_attach_that_fails_after_its_claim_finishes_on_the_next_join_with_the_same_code() {
    let pair = pair();
    let a = &pair.space.device;
    let old = device_id(a);
    a.engine.detach().expect("A detaches");
    let code = pair.b.engine.issue_pairing(None).expect("B issues a code").code;
    let before = pair.b.engine.devices().expect("the device list").len();
    for _ in 0..4 {
        a.transport
            .fault_when(Method::Get, &format!("/devices/{old}"), Fault::LoseReply);
    }

    let result = a.engine.join(SERVER_URL, &code, "Laptop", seed_settings());

    assert!(matches!(result, Err(SyncError::Transport { .. })), "{result:?}");
    assert_eq!(device_id(a), old, "the file has not switched");
    let claimed: Vec<Uuid> = pair
        .b
        .engine
        .devices()
        .expect("the device list")
        .into_iter()
        .map(|device| device.id)
        .collect();
    assert_eq!(claimed.len(), before + 1, "the claim landed");

    let relaunched = pair.space.server.relaunch(a);
    let joined = relaunched
        .engine
        .join(SERVER_URL, &code, "Laptop", seed_settings())
        .expect("the next join finishes the re-attach");

    assert_eq!(joined.mode, JoinMode::Reattach);
    let device = device_id(&relaunched);
    assert_ne!(device, old, "a new device id");
    assert!(claimed.contains(&device), "the device the first claim made");
    assert_eq!(
        pair.b.engine.devices().expect("the device list").len(),
        before + 1,
        "no second device"
    );
    relaunched.engine.sync_now().expect("the claimed device's token works");
    assert_eq!(
        relaunched.count("SELECT COUNT(*) FROM sync_enrolling"),
        0,
        "the switch records the claim"
    );
}

#[test]
fn an_edit_made_while_detached_loses_to_a_newer_one_made_elsewhere() {
    let pair = pair();
    let a = &pair.space.device;
    a.engine.detach().expect("A detaches");
    rename(a, &pair, "The older name from A");
    // WHY: in the same millisecond, the device ids would decide which name is newer.
    set_clock_ahead(&pair.b, 1);
    rename(&pair.b, &pair, "The newer name from B");
    pair.b.engine.sync_now().expect("B syncs");

    reattach(&pair);
    sync_both(&pair);

    let newer = "The newer name from B".to_string();
    assert_eq!((title(a, &pair), title(&pair.b, &pair)), (newer.clone(), newer));
}

#[test]
fn tags_added_before_a_raise_survive_a_re_attach() {
    let pair = pair();
    let a = &pair.space.device;
    pair.space.set_schema(Kind::Entries, 1);
    a.engine.sync_now().expect("A notes the schema");
    let card = a.add_card(&pair.library.deck, &pair.library.template, "tagged");
    update_entries_tags(
        &a.db,
        UpdateEntriesTagsData {
            ids: vec![a.card_entry(&card)],
            add: vec!["verbs".to_string()],
            remove: Vec::new(),
        },
    )
    .expect("the entry is tagged");
    assert_eq!(
        a.count("SELECT COUNT(*) FROM sync_held"),
        1,
        "the tags wait for a raise"
    );
    a.engine.detach().expect("A detaches");

    reattach(&pair);
    a.engine.sync_now().expect("A syncs");
    pair.space.set_schema(Kind::Entries, 2);
    sync_both(&pair);

    let tags = |device: &Device| {
        device.text(&format!(
            "SELECT e.tags FROM entries e JOIN cards c ON c.entry_id = e.id WHERE c.id = '{card}'"
        ))
    };
    let expected = r#"["verbs"]"#.to_string();
    assert_eq!((tags(a), tags(&pair.b)), (expected.clone(), expected));
}

#[test]
fn a_reset_that_lost_to_a_later_grade_ends_the_same_on_every_device_after_a_re_attach() {
    let pair = pair();
    let (a, b, card) = (&pair.space.device, &pair.b, &pair.library.card);
    a.grade_at(card, 1, -20 * i64::try_from(DAY_MS).expect("a day fits"));
    sync_both(&pair);
    reset_card_progress(&a.db, ResetCardProgressData { id: card.clone() }).expect("the card is reset");
    // WHY: in the same millisecond as the reset, the grade would not be the later write.
    set_clock_ahead(b, 1);
    b.grade_at(card, 2, 0);
    b.engine.sync_now().expect("B syncs");
    // A re-bootstraps, which brings B's grade, and loses the network before it pushes the reset.
    pair.space.server.backdate(device_id(a), 91 * DAY_MS);
    for _ in 0..4 {
        a.transport.fault_on("/push", Fault::Reply(proxy_page(502)));
    }
    a.engine.sync_now().expect_err("the push never reaches the server");
    a.engine.detach().expect("A detaches");

    reattach(&pair);
    sync_both(&pair);

    let progress = |device: &Device| {
        (
            device.count(&format!("SELECT reps FROM cards WHERE id = '{card}'")),
            device.reviews(card),
        )
    };
    assert_eq!(progress(a), (2, 1), "(reps, reviews): B graded after the reset");
    assert_eq!(progress(b), progress(a));
}

#[test]
fn a_deck_held_for_an_app_update_arrives_whole_after_a_re_attach() {
    let pair = pair();
    let a = &pair.space.device;
    // The space writes `decks` above what this app writes, so a deck made here waits for an app update.
    pair.space.set_schema(Kind::Decks, Kind::Decks.spec().schema + 1);
    let deck = a.add_deck(&pair.library.algorithm, &pair.library.template, "Held");
    let before = a.add_card(&deck, &pair.library.template, "before the re-attach");
    a.engine.sync_now().expect("A syncs");
    assert_eq!(
        a.count("SELECT COUNT(*) FROM sync_held"),
        5,
        "the deck, its two pointers, the entry, and the card"
    );
    a.engine.detach().expect("A detaches");

    reattach(&pair);
    let after = a.add_card(&deck, &pair.library.template, "after the re-attach");
    a.engine.sync_now().expect("A syncs");
    // WHY: the harness cannot update the app, so the space's schema moves to one this app writes.
    pair.space.set_schema(Kind::Decks, 1);
    sync_both(&pair);

    let b = &pair.b;
    assert!(b.deck(&deck).is_some(), "the deck");
    assert!(b.has_card(&before), "the card from before the re-attach");
    assert!(b.has_card(&after), "the card from after it");
    assert_eq!(
        a.count("SELECT (SELECT COUNT(*) FROM sync_held) + (SELECT COUNT(*) FROM sync_outbox)"),
        0
    );
}

#[test]
fn an_image_whose_push_lost_its_reply_before_a_re_attach_reaches_the_other_device() {
    let pair = pair();
    let (a, b) = (&pair.space.device, &pair.b);
    let image = a.add_image(1, 2_000);
    let card = a.add_card(&pair.library.deck, &pair.library.template, &links(&[&image]));
    for _ in 0..4 {
        a.transport.fault_on("/push", Fault::LoseReply);
    }
    a.engine.sync_now().expect_err("the push gets no reply");
    a.engine.detach().expect("A detaches");

    reattach(&pair);
    a.engine.sync_now().expect("A syncs");
    b.engine.sync_now().expect("B syncs");

    assert!(b.has_card(&card));
    assert_eq!(b.file(&image), a.file(&image));
    assert!(b.file(&image).is_some(), "B has the image");
    assert_eq!(
        a.count("SELECT is_checking_attachments FROM sync_state"),
        0,
        "the check ran"
    );
}

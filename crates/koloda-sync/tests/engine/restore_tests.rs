//! A server restore seen from devices: heal re-pushes what the backup lacks, and an authoritative restore discards
//! local data once the host accepts it (`crates/koloda-sync-proto/PROTOCOL.md` §Server restore).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use koloda::app::init::seed_db;
use koloda::domain::algorithms::{UpdateAlgorithmData, UpdateAlgorithmValues};
use koloda::domain::attachments::AddAttachmentData;
use koloda::domain::decks::DeleteDeckData;
use koloda::domain::templates::DeleteTemplateData;
use koloda::repo::attachments::add_attachment;
use koloda::repo::sync::join::JoinMode;
use koloda::repo::templates::delete_template;
use koloda::repo::{algorithms, decks};
use koloda_server::restore::RestoreOptions;
use koloda_sync::error::SyncError;
use koloda_sync::pairing::ImportMode;
use koloda_sync::status::{State, Stop};
use koloda_sync::transport::Method;
use koloda_sync_proto::envelope::Envelope;
use koloda_sync_proto::hlc::{DeviceId, Hlc, Stamp};
use koloda_sync_proto::payload::{Delete, Payload, Title};
use koloda_sync_proto::registry::{Group, Kind, Lane};
use koloda_sync_proto::transport::{ErrorCode, IssuePairing, Outcome, Pairing, RestoreMode};
use tempfile::TempDir;
use uuid::Uuid;

use crate::common::{error_reply, system_ms, Device, Fault, Space, TestServer, SERVER_URL};
use crate::fixtures::{algorithm_data, seed_data, seed_settings, Library};

const MINUTE_MS: i64 = 60 * 1000;
const DAY_MS: i64 = 24 * 60 * MINUTE_MS;
const IMPORT_PENDING: &str = "SELECT COUNT(*) FROM sync_state WHERE join_phase = 'import_pending'";

impl Device {
    fn sync(&self) {
        self.engine.sync_now().expect("the device syncs");
    }

    fn edit(&self, card: &str, front: &str) {
        self.edit_card(card, front);
    }

    fn epoch(&self) -> Uuid {
        Uuid::from_bytes(self.state().expect("the device is enrolled").epoch.expect("an epoch"))
    }
}

/// A space whose creator A and joiner B hold a synced library.
struct Pair {
    space: Space,
    b: Device,
    library: Library,
}

fn pair() -> Pair {
    let space = Space::new();
    let library = space.device.library();
    space.device.sync();
    let b = space.server.join(&space.device);
    b.sync();
    Pair { space, b, library }
}

impl Pair {
    fn a(&self) -> &Device {
        &self.space.device
    }

    /// A device that joins after everything, so it holds exactly what the space holds.
    fn witness(&self) -> Device {
        let witness = self.space.server.join(self.a());
        witness.sync();
        witness
    }
}

#[test]
fn a_write_after_the_backup_below_an_unrelated_restored_head_reaches_the_restored_space() {
    let pair = pair();
    let a = pair.a();
    // A rename stamped ahead of every device's clock is in the backup; A never pulls it before writing.
    pair.space.raw_push(
        &pair.library.deck,
        None,
        pair.space.raw_stamp(4 * 60 * 1000),
        &Payload::DeckTitle(Title {
            title: "Ahead".to_string(),
            updated_at: None,
        }),
    );
    let backup = pair.space.server.backup();
    let card = a.add_card(&pair.library.deck, &pair.library.template, "after the backup");
    a.sync();

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();

    let current = pair
        .space
        .server
        .current_epoch(&format!("/v1/spaces/{}/", pair.space.space_id()));
    assert_eq!(Some(a.epoch()), current, "A moved to the restored epoch");
    assert!(
        pair.witness().has_card(&card),
        "the restored space takes A's write again"
    );
}

#[test]
fn a_write_whose_device_is_gone_is_re_pushed_by_another() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let card = pair.a().add_card(&pair.library.deck, &pair.library.template, "A's");
    pair.a().sync();
    pair.b.sync();

    pair.space.server.restore(&backup, RestoreMode::Heal);
    pair.b.sync();

    assert!(pair.witness().has_card(&card));
}

#[test]
fn a_foreign_low_tombstone_after_the_backup_still_fences_after_the_restore() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let low = Stamp {
        hlc: Hlc::new(system_ms() - 10 * 60 * 1000, 0).expect("wall time fits"),
        device: DeviceId(pair.space.raw.device_id),
    };
    pair.space.raw_push(
        &pair.library.deck,
        None,
        low,
        &Payload::Delete {
            kind: Kind::Decks,
            delete: Delete { successor: None },
        },
    );
    pair.a().sync();
    assert!(
        pair.a().deck(&pair.library.deck).is_none(),
        "the tombstone applies whatever its stamp"
    );

    pair.space.server.restore(&backup, RestoreMode::Heal);
    pair.a().sync();

    assert!(pair.witness().deck(&pair.library.deck).is_none());
}

#[test]
fn the_same_backup_restored_twice_heals_twice_without_re_pairing() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let card = pair.a().add_card(&pair.library.deck, &pair.library.template, "twice");
    pair.a().sync();

    pair.space.server.restore(&backup, RestoreMode::Heal);
    pair.a().sync();
    let first = pair.a().epoch();
    pair.space.server.restore(&backup, RestoreMode::Heal);
    pair.a().sync();

    assert_ne!(pair.a().epoch(), first, "the second restore issued another epoch");
    assert!(pair.witness().has_card(&card));
}

#[test]
fn a_tombstone_and_a_create_of_one_entity_stay_deleted_in_either_order() {
    for is_tombstone_first in [true, false] {
        let pair = pair();
        let backup = pair.space.server.backup();
        let card = pair.a().add_card(&pair.library.deck, &pair.library.template, "doomed");
        pair.a().sync();
        pair.b.sync();
        pair.b.delete_card(&card);
        pair.b.sync();

        // A never pulled the delete, so it re-pushes the create; B holds only the tombstone.
        pair.space.server.restore(&backup, RestoreMode::Heal);
        if is_tombstone_first {
            pair.b.sync();
            pair.a().sync();
        } else {
            pair.a().sync();
            pair.b.sync();
            pair.a().sync();
        }

        assert!(!pair.witness().has_card(&card), "tombstone first: {is_tombstone_first}");
        assert!(!pair.a().has_card(&card), "tombstone first: {is_tombstone_first}");
    }
}

#[test]
fn a_card_whose_deck_is_also_new_heals_without_existence() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let a = pair.a();
    let deck = a.add_deck(&pair.library.algorithm, &pair.library.template, "New");
    let card = a.add_card(&deck, &pair.library.template, "nuevo");
    a.sync();

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();

    assert!(!pair.space.outcomes(a).contains(&Outcome::Existence));
    let witness = pair.witness();
    assert!(witness.deck(&deck).is_some());
    assert!(witness.has_card(&card));
}

#[test]
fn a_clock_pause_during_a_heal_leaves_re_pushed_stamps_alone() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let a = pair.a();
    let card = a.add_card(&pair.library.deck, &pair.library.template, "stamped");
    a.sync();
    let written = Hlc::from_raw(
        u64::try_from(a.count(&format!(
            "SELECT hlc FROM sync_origins WHERE kind = 'cards' AND id = '{card}' AND group_name = 'create'"
        )))
        .expect("stamps are positive"),
    );
    pair.space.server.restore(&backup, RestoreMode::Heal);
    // The heal's rows are queued, then the push fails and the clock goes wrong before they go out.
    a.transport
        .fault_on("/push", Fault::Reply(error_reply(500, ErrorCode::Internal)));
    a.engine.sync_now().expect_err("the push fails");
    pair.space.server.clock.set_offset(10 * MINUTE_MS);
    a.engine.sync_now().expect_err("the cycle pauses for the clock");
    pair.space.server.clock.set_offset(0);

    a.sync();

    let page = pair.space.raw_pull(Lane::Hot, 0);
    let create = page
        .entries
        .iter()
        .map(|entry| Envelope::decode(&entry.envelope).expect("envelope decodes").header)
        .find(|header| header.id == card && header.group == Some(Group::Create))
        .expect("the card's create is in the space");
    assert_eq!(
        create.stamp.hlc, written,
        "the re-pushed create keeps the stamp it was written with"
    );
}

#[test]
fn only_a_stale_re_pusher_holding_an_images_bytes_uploads_it() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let a = pair.a();
    let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
    bytes.extend((0..64_u8).collect::<Vec<_>>());
    let image = add_attachment(
        &a.db,
        AddAttachmentData {
            bytes,
            width: None,
            height: None,
        },
    )
    .expect("the image is stored")
    .id;
    let card = a.add_card(
        &pair.library.deck,
        &pair.library.template,
        &format!("![x](attachment:{image})"),
    );
    a.sync();
    // B takes the card, but its fetch of the image fails, so B never holds the bytes.
    pair.b.transport.fault_when(
        Method::Get,
        "/attachments/",
        Fault::Reply(error_reply(404, ErrorCode::NotFound)),
    );
    pair.b.sync();
    assert!(pair.b.file(&image).is_none());

    // B's re-push of the card lands first; A's comes back `stale`, still told the bytes are missing.
    pair.space.server.restore(&backup, RestoreMode::Heal);
    pair.b.sync();
    a.sync();

    let witness = pair.witness();
    assert!(witness.has_card(&card));
    assert!(
        witness.file(&image).is_some(),
        "A uploaded the bytes, so a new device fetches them"
    );
}

#[test]
fn a_device_offline_across_two_restores_heals_once_for_both() {
    let pair = pair();
    let a = pair.a();
    let older = pair.space.server.backup();
    let first = a.add_card(&pair.library.deck, &pair.library.template, "first");
    a.sync();
    pair.b.sync();
    let newer = pair.space.server.backup();
    let second = a.add_card(&pair.library.deck, &pair.library.template, "second");
    a.sync();
    pair.b.sync();

    // A is gone; B is offline across both restores.
    pair.space.server.restore(&newer, RestoreMode::Heal);
    pair.space.server.restore(&older, RestoreMode::Heal);
    pair.b.sync();

    let witness = pair.witness();
    assert!(witness.has_card(&first) && witness.has_card(&second));
}

#[test]
fn an_edit_waiting_at_the_restore_reaches_the_space() {
    let pair = pair();
    let backup = pair.space.server.backup();
    let a = pair.a();
    let card = a.add_card(&pair.library.deck, &pair.library.template, "draft");
    a.sync();
    a.edit(&card, "final");

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();

    assert_eq!(a.count("SELECT COUNT(*) FROM sync_outbox"), 0);
    assert_eq!(pair.witness().card_front(&card), "final");
}

fn is_held(device: &Device) -> bool {
    device.engine.status().expect("status reads").state == State::Stopped(Stop::AuthoritativeRestore)
}

/// Syncs into the held restore, accepts it, and syncs again from the restored space.
fn accept(device: &Device) {
    device.engine.sync_now().expect_err("the restore waits for the host");
    assert!(is_held(device));
    device.engine.accept_restore().expect("the host accepts");
    device.sync();
}

#[test]
fn a_mass_delete_is_undone_on_every_device_once_each_accepts() {
    let pair = pair();
    let a = pair.a();
    let offline = pair.witness();
    let backup = pair.space.server.backup();
    decks::delete_deck(
        &a.db,
        DeleteDeckData {
            id: pair.library.deck.clone(),
        },
    )
    .expect("A deletes the deck");
    a.sync();
    pair.b.sync();
    assert!(pair.b.deck(&pair.library.deck).is_none());

    let algorithms = a.ids("algorithms");
    pair.space.server.restore(&backup, RestoreMode::Authoritative);
    a.engine.sync_now().expect_err("the restore waits for the host");

    assert!(is_held(a));
    assert!(
        a.deck(&pair.library.deck).is_none(),
        "nothing changes before the host accepts"
    );
    assert_eq!(
        a.ids("algorithms"),
        algorithms,
        "nothing is deleted before the host accepts"
    );
    a.engine.accept_restore().expect("the host accepts");
    a.sync();
    accept(&pair.b);
    accept(&offline);
    for device in [a, &pair.b, &offline] {
        assert!(
            device.has_card(&pair.library.card),
            "every device holds the backup's card again"
        );
        assert_eq!(device.ids("decks"), a.ids("decks"));
        assert!(!is_held(device));
    }
}

#[test]
fn a_write_waiting_at_an_authoritative_restore_is_gone_and_no_seq_is_reused() {
    let pair = pair();
    let a = pair.a();
    let own = a.state().expect("the device is enrolled").device_id;
    let backup = pair.space.server.backup();
    let lost = a.add_card(&pair.library.deck, &pair.library.template, "lost");

    pair.space.server.restore(&backup, RestoreMode::Authoritative);
    accept(a);
    let kept = a.add_card(&pair.library.deck, &pair.library.template, "kept");
    a.sync();

    assert!(!a.has_card(&lost), "a write made after the backup is gone on purpose");
    assert_eq!(a.state().expect("the device is enrolled").device_id, own, "no fork");
    assert!(!pair.space.outcomes(a).contains(&Outcome::SeqReused));
    assert!(pair.witness().has_card(&kept));
}

#[test]
fn a_device_offline_across_an_authoritative_then_a_heal_restore_takes_the_authoritative_backup() {
    let pair = pair();
    let a = pair.a();
    let first = pair.space.server.backup();
    let offline_write = pair.b.add_card(&pair.library.deck, &pair.library.template, "B offline");
    decks::delete_deck(
        &a.db,
        DeleteDeckData {
            id: pair.library.deck.clone(),
        },
    )
    .expect("A deletes the deck");
    a.sync();
    pair.space.server.restore(&first, RestoreMode::Authoritative);
    accept(a);
    let later = a.add_card(&pair.library.deck, &pair.library.template, "after the first restore");
    a.sync();
    let second = pair.space.server.backup();
    pair.space.server.restore(&second, RestoreMode::Heal);
    a.sync();

    accept(&pair.b);

    assert!(pair.b.has_card(&later));
    assert!(
        !pair.b.has_card(&offline_write),
        "the authoritative restore discarded B's write"
    );
    assert_eq!(pair.b.ids("cards"), a.ids("cards"));
}

#[test]
fn a_cycle_runs_again_across_three_restores_and_stops_at_a_fourth() {
    for (restores, is_finished) in [(3, true), (4, false)] {
        let space = Space::new();
        let a = &space.device;
        a.library();
        a.sync();
        let backup = space.server.backup();
        let (reached, on_reached) = std::sync::mpsc::channel();
        let (resume, on_resume) = std::sync::mpsc::channel::<()>();
        let mut left = restores;
        a.transport.observe(move |request| {
            if left > 0 && request.url.contains("/devices/") {
                left -= 1;
                reached.send(()).expect("the test listens");
                on_resume.recv().expect("the test resumes the call");
            }
        });

        // WHY: each restore lands just before a cycle's device record, so the cycle meets it and starts again.
        let result = std::thread::scope(|scope| {
            let syncing = scope.spawn(|| a.engine.sync_now());
            for _ in 0..restores {
                on_reached.recv().expect("the cycle reads its device record");
                space.server.restore(&backup, RestoreMode::Heal);
                resume.send(()).expect("the call goes on");
            }
            syncing.join().expect("the cycle returns")
        });

        assert_eq!(result.is_ok(), is_finished, "{restores} restores: {result:?}");
        let current = space
            .server
            .current_epoch(&format!("/v1/spaces/{}/push", space.space_id()));
        assert_eq!(Some(a.epoch()), current, "{restores} restores: each one was applied");
        if !is_finished {
            assert!(matches!(result, Err(SyncError::Restored { .. })), "{result:?}");
            a.sync();
        }
    }
}

/// A host call A makes in the pair's space, with the method and the path of the request it sends.
struct HostCall {
    name: &'static str,
    call: fn(&Pair) -> Result<(), SyncError>,
    method: Method,
    path: fn(&Pair) -> String,
}

fn b_id(pair: &Pair) -> Uuid {
    pair.b.state().expect("B is enrolled").device_id
}

fn host_calls() -> [HostCall; 3] {
    [
        HostCall {
            name: "devices",
            call: |pair| pair.a().engine.devices().map(|_| ()),
            method: Method::Get,
            path: |pair| format!("/v1/spaces/{}/devices", pair.space.space_id()),
        },
        HostCall {
            name: "revoke_device",
            call: |pair| pair.a().engine.revoke_device(b_id(pair)),
            method: Method::Delete,
            path: |pair| format!("/v1/spaces/{}/devices/{}", pair.space.space_id(), b_id(pair)),
        },
        HostCall {
            name: "issue_pairing",
            call: |pair| pair.a().engine.issue_pairing(None).map(|_| ()),
            method: Method::Post,
            path: |pair| format!("/v1/spaces/{}/pairings", pair.space.space_id()),
        },
    ]
}

#[test]
fn a_host_call_after_a_heal_restore_applies_it_and_succeeds() {
    for host_call in host_calls() {
        let pair = pair();
        let backup = pair.space.server.backup();
        pair.space.server.restore(&backup, RestoreMode::Heal);

        let result = (host_call.call)(&pair);

        let name = host_call.name;
        assert!(result.is_ok(), "{name}: {result:?}");
        let current = pair
            .space
            .server
            .current_epoch(&format!("/v1/spaces/{}/", pair.space.space_id()));
        assert_eq!(Some(pair.a().epoch()), current, "{name}: A moved to the restored epoch");
    }
}

#[test]
fn a_host_call_after_an_authoritative_restore_holds_it_and_sends_nothing_more() {
    for host_call in host_calls() {
        let pair = pair();
        let a = pair.a();
        let backup = pair.space.server.backup();
        pair.space.server.restore(&backup, RestoreMode::Authoritative);
        let before = a.transport.sent().len();

        let result = (host_call.call)(&pair);

        let name = host_call.name;
        assert!(matches!(result, Err(SyncError::RestoreHeld)), "{name}: {result:?}");
        assert!(is_held(a), "{name}: the status shows the held restore");
        let path = (host_call.path)(&pair);
        let sent = a.transport.sent();
        let calls = sent[before..]
            .iter()
            .filter(|request| request.method == host_call.method && request.url.ends_with(path.as_str()))
            .count();
        assert_eq!(calls, 1, "{name}: the call was not repeated on the held epoch");
    }
}

#[test]
fn a_detach_repeats_across_three_restores_and_stops_at_a_fourth() {
    for (restores, is_detached) in [(3, true), (4, false)] {
        let space = Space::new();
        let a = &space.device;
        let backup = space.server.backup();
        let (reached, on_reached) = std::sync::mpsc::channel();
        let (resume, on_resume) = std::sync::mpsc::channel::<()>();
        let mut left = restores;
        a.transport.observe(move |request| {
            if left > 0 && request.method == Method::Delete && request.url.contains("/devices/") {
                left -= 1;
                reached.send(()).expect("the test listens");
                on_resume.recv().expect("the test resumes the call");
            }
        });

        // WHY: each restore lands just before a revoke, so the revoke meets it and repeats on the new epoch.
        let result = std::thread::scope(|scope| {
            let detaching = scope.spawn(|| a.engine.detach());
            for _ in 0..restores {
                on_reached.recv().expect("the detach sends its revoke");
                space.server.restore(&backup, RestoreMode::Heal);
                resume.send(()).expect("the call goes on");
            }
            detaching.join().expect("the detach returns")
        });

        assert_eq!(result.is_ok(), is_detached, "{restores} restores: {result:?}");
        assert_eq!(
            a.count("SELECT detached_at IS NOT NULL FROM sync_state") == 1,
            is_detached,
            "{restores} restores"
        );
        if !is_detached {
            assert!(matches!(result, Err(SyncError::Restored { .. })), "{result:?}");
        }
    }
}

/// A file of its own rows that joined A's space and waits for Add or Replace.
fn waiting_joiner(space: &Space) -> Device {
    let b = space.server.device();
    seed_db(&b.db, seed_data(100)).expect("B starts fresh");
    b.library();
    let code = space.device.engine.issue_pairing(None).expect("a code is issued").code;
    let joined = b
        .engine
        .join(SERVER_URL, &code, "Phone", seed_settings())
        .expect("B claims the code");
    assert_eq!(joined.mode, JoinMode::Used, "B waits for its choice");
    b
}

#[test]
fn an_add_or_a_replace_after_a_heal_restore_applies_it_and_finishes() {
    for mode in [ImportMode::Add, ImportMode::Replace] {
        let space = Space::new();
        space.device.library();
        space.device.sync();
        let b = waiting_joiner(&space);
        let backup = space.server.backup();
        space.server.restore(&backup, RestoreMode::Heal);

        let result = b.engine.import(mode);

        assert!(result.is_ok(), "{mode:?}: {result:?}");
        assert_eq!(b.count(IMPORT_PENDING), 0, "{mode:?}: B made its choice");
        let current = space.server.current_epoch(&format!("/v1/spaces/{}/", space.space_id()));
        assert_eq!(Some(b.epoch()), current, "{mode:?}: B moved to the restored epoch");
    }
}

#[test]
fn a_join_whose_probe_meets_a_heal_restore_repeats_the_probe_and_joins() {
    let space = Space::with(|device| seed_db(&device.db, seed_data(77)).expect("A starts fresh"));
    space.device.sync();
    let code = space.device.engine.issue_pairing(None).expect("a code is issued").code;
    let b = space.server.device();
    seed_db(&b.db, seed_data(100)).expect("B starts fresh");
    let (reached, on_reached) = std::sync::mpsc::channel();
    let (resume, on_resume) = std::sync::mpsc::channel::<()>();
    let mut is_first = true;
    b.transport.observe(move |request| {
        if is_first && request.url.contains("/ids/known") {
            is_first = false;
            reached.send(()).expect("the test listens");
            on_resume.recv().expect("the test resumes the probe");
        }
    });

    // WHY: the backup is taken after the claim, so the restored space still knows B's device.
    let joined = std::thread::scope(|scope| {
        let joining = scope.spawn(|| b.engine.join(SERVER_URL, &code, "Phone", seed_settings()));
        on_reached.recv().expect("B probes the space");
        let backup = space.server.backup();
        space.server.restore(&backup, RestoreMode::Heal);
        resume.send(()).expect("the probe goes on");
        joining.join().expect("the join returns")
    });

    let joined = joined.expect("B joins");
    assert_eq!(joined.mode, JoinMode::UntouchedSeed);
    assert_eq!(b.count(IMPORT_PENDING), 0, "B's seed joined without asking");
    let current = space.server.current_epoch(&format!("/v1/spaces/{}/", space.space_id()));
    assert_eq!(Some(b.epoch()), current, "B moved to the restored epoch");
}

#[test]
fn a_held_restore_survives_a_relaunch_and_deletes_nothing() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let waiting = a.add_card(&pair.library.deck, &pair.library.template, "waiting");
    pair.space.server.restore(&backup, RestoreMode::Authoritative);
    a.engine.sync_now().expect_err("the restore waits for the host");

    let relaunched = pair.space.server.relaunch(a);

    assert!(is_held(&relaunched), "the record outlives the relaunch");
    relaunched.engine.sync_now().expect_err("still waiting");
    assert!(relaunched.has_card(&waiting));
    assert_eq!(
        relaunched.count("SELECT COUNT(*) FROM sync_outbox"),
        2,
        "the entry's and its card's creates"
    );
}

#[test]
fn a_device_holding_an_authoritative_restore_leaves_with_its_rows_and_re_attaches_into_the_hold() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let waiting = a.add_card(&pair.library.deck, &pair.library.template, "waiting");
    pair.space.server.restore(&backup, RestoreMode::Authoritative);
    a.engine.sync_now().expect_err("the restore waits for the host");
    let own = a.state().expect("enrolled").device_id;

    a.engine.detach().expect("the device leaves while the restore waits");

    assert!(a.has_card(&waiting), "leaving keeps the rows");
    assert_eq!(
        a.count("SELECT COUNT(*) FROM sync_outbox"),
        2,
        "and the pending writes, the entry's and its card's creates"
    );
    assert_eq!(
        a.engine.status().expect("status reads").state,
        State::Stopped(Stop::Revoked)
    );
    accept(&pair.b);
    let listed = pair.b.engine.devices().expect("the list reads");
    let record = listed.iter().find(|device| device.id == own).expect("A is listed");
    assert!(record.revoked_at.is_some(), "the revoke reached the restored space");

    reattach(a, &break_glass_code(&pair.space), SERVER_URL);
    assert!(is_held(a), "the re-attach meets the same restore");
    accept(a);
    assert!(!a.has_card(&waiting), "the write after the backup is gone");
    assert_eq!(a.ids("cards"), pair.b.ids("cards"));
}

/// A code for `device`'s space from the setup token, as `koloda-server pair` gives one when no device can.
fn break_glass_code(space: &Space) -> String {
    let (status, reply) = space.server.post::<_, Pairing>(
        &format!("/v1/spaces/{}/pairings", space.space_id()),
        Some(&space.server.setup_token),
        &IssuePairing::default(),
    );
    assert_eq!(status, 200, "{:?}", reply.error);
    reply.ok.expect("a pairing code").code
}

fn reattach(device: &Device, code: &str, url: &str) {
    let joined = device
        .engine
        .join(url, code, "Again", seed_settings())
        .expect("the file re-attaches");
    assert_eq!(joined.mode, JoinMode::Reattach);
}

/// Whether the next cycle tells `device` to pair again, and the status still asks after another cycle and a relaunch.
fn is_told_to_pair_again(server: &TestServer, device: &Device) -> bool {
    let is_asking =
        |device: &Device| device.engine.status().expect("status reads").state == State::Stopped(Stop::Restored);
    matches!(device.engine.sync_now(), Err(SyncError::PairAgain))
        && is_asking(device)
        && matches!(device.engine.sync_now(), Err(SyncError::Detached))
        && is_asking(device)
        && is_asking(&server.relaunch(device))
}

#[test]
fn a_deck_move_made_after_a_raise_survives_a_restore_from_before_it() {
    let space = Space::new();
    space.set_schema(Kind::Decks, 1);
    let a = &space.device;
    let library = a.library();
    let parent = a.add_deck(&library.algorithm, &library.template, "Languages");
    a.sync();
    let backup = space.server.backup();
    space.set_schema(Kind::Decks, 2);
    a.move_deck(&library.deck, &parent);
    a.sync();
    assert_eq!(
        a.count("SELECT COUNT(*) FROM sync_outbox"),
        0,
        "the space took the move"
    );

    space.server.restore(&backup, RestoreMode::Heal);
    a.sync();
    space.set_schema(Kind::Decks, 2);
    a.sync();

    let witness = space.server.join(a);
    witness.sync();
    let moved = witness.deck(&library.deck).expect("the deck exists");
    assert_eq!(moved.parent_id, Some(parent));
}

/// Loses the reply of the next push and of its three retries.
fn lose_push(device: &Device) {
    for _ in 0..4 {
        device.transport.fault_on("/push", Fault::LoseReply);
    }
    device.engine.sync_now().expect_err("the push gets no reply");
}

/// A space whose `decks` were raised after the backup, with a deck of A's to move under another one.
struct Raised {
    space: Space,
    b: Device,
    library: Library,
    parent: String,
    backup: TempDir,
}

fn raised_after_the_backup() -> Raised {
    let space = Space::new();
    space.set_schema(Kind::Decks, 1);
    let a = &space.device;
    let library = a.library();
    let parent = a.add_deck(&library.algorithm, &library.template, "Languages");
    a.sync();
    let b = space.server.join(a);
    b.sync();
    let backup = space.server.backup();
    space.set_schema(Kind::Decks, 2);
    a.sync();
    Raised {
        space,
        b,
        library,
        parent,
        backup,
    }
}

impl Raised {
    fn change_deck(&self) {
        let (a, library) = (&self.space.device, &self.library);
        a.update_deck(&library.deck, "Renamed", &library.algorithm, &library.template);
        a.move_deck(&library.deck, &self.parent);
    }

    /// Restores the backup, and checks that A goes on under its own id, receives, and brings both changes back.
    fn restore_and_check(&self) {
        let (space, a, library) = (&self.space, &self.space.device, &self.library);
        let device_id = a.state().expect("A is enrolled").device_id;
        space.server.restore(&self.backup, RestoreMode::Heal);
        space
            .server
            .server()
            .set_quota(space.space_id(), None)
            .expect("the space has room");
        let card = self.b.add_card(&library.deck, &library.template, "written on B");
        self.b.sync();

        a.sync();

        assert!(a.has_card(&card), "A goes on receiving");
        assert_eq!(a.state().expect("A is enrolled").device_id, device_id, "A did not fork");
        let deck = |device: &Device| device.deck(&library.deck).expect("the deck exists");
        let early = space.server.join(a);
        early.sync();
        assert_eq!(
            (deck(&early).title, deck(&early).parent_id),
            ("Renamed".to_string(), None),
            "the rename goes out at the restored schema, and the move waits"
        );
        space.set_schema(Kind::Decks, 2);
        a.sync();
        early.sync();
        assert_eq!(deck(&early).parent_id, Some(self.parent.clone()));
    }
}

#[test]
fn a_push_in_flight_at_a_restore_from_before_a_raise_goes_out_at_the_restored_schema() {
    let raised = raised_after_the_backup();
    raised.change_deck();
    lose_push(&raised.space.device);

    raised.restore_and_check();
}

#[test]
fn a_write_held_for_room_goes_out_at_the_schema_of_a_space_restored_from_before_a_raise() {
    let raised = raised_after_the_backup();
    let server = raised.space.server.server();
    server
        .set_quota(raised.space.space_id(), Some(1))
        .expect("the quota is set");
    raised.change_deck();
    raised.space.device.sync();
    assert!(
        raised
            .space
            .device
            .count("SELECT COUNT(*) FROM sync_held WHERE reason = 'quota'")
            > 0
    );

    raised.restore_and_check();
}

#[test]
fn a_push_in_flight_that_the_backup_holds_is_answered_as_a_replay() {
    // WHY: A meets both restores at once and gets the older one's cutoffs, which are below the push.
    for is_after_an_older_restore in [false, true] {
        let pair = pair();
        let a = pair.a();
        let older = pair.space.server.backup();
        let card = a.add_card(&pair.library.deck, &pair.library.template, "sent before the backup");
        lose_push(a);
        let device_id = a.state().expect("A is enrolled").device_id;
        let in_flight = a.outbox().len();
        assert!(in_flight > 0);
        let backup = pair.space.server.backup();

        if is_after_an_older_restore {
            pair.space.server.restore(&older, RestoreMode::Heal);
        }
        pair.space.server.restore(&backup, RestoreMode::Heal);
        a.sync();

        let case = format!("after an older restore: {is_after_an_older_restore}");
        assert_eq!(
            a.state().expect("A is enrolled").device_id,
            device_id,
            "{case}: A did not fork"
        );
        assert!(a.outbox().is_empty(), "{case}");
        assert!(pair.witness().has_card(&card), "{case}");
    }
}

#[test]
fn a_push_in_flight_that_the_backup_held_for_room_goes_out_after_pairing_again() {
    let pair = pair();
    let a = pair.a();
    let set_quota = |quota| {
        let server = pair.space.server.server();
        server
            .set_quota(pair.space.space_id(), quota)
            .expect("the quota is set");
    };
    set_quota(Some(1));
    let card = a.add_card(&pair.library.deck, &pair.library.template, "held for room");
    lose_push(a);
    let backup = pair.space.server.backup();

    pair.space.server.restore_with(
        &backup,
        RestoreOptions {
            mode: RestoreMode::Heal,
            is_rotating_tokens: true,
        },
    );
    set_quota(None);
    assert!(is_told_to_pair_again(&pair.space.server, a));
    reattach(a, &break_glass_code(&pair.space), SERVER_URL);
    a.sync();

    assert!(
        pair.witness().has_card(&card),
        "the write the backup held goes out under the new id"
    );
}

#[test]
fn a_device_enrolled_after_the_backup_pairs_again_and_its_writes_reach_the_space() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let late = pair.space.server.join(a);
    late.sync();
    let card = late.add_card(&pair.library.deck, &pair.library.template, "late");
    late.sync();

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();

    assert!(is_told_to_pair_again(&pair.space.server, &late));
    assert!(late.state().is_some() && late.count("SELECT detached_at IS NOT NULL FROM sync_state") == 1);
    let code = a.engine.issue_pairing(None).expect("A issues a code").code;
    reattach(&late, &code, SERVER_URL);
    late.sync();
    assert!(
        pair.witness().has_card(&card),
        "the late device's write reached the restored space"
    );
}

#[test]
fn a_deck_deleted_before_a_laptop_joined_comes_back_to_it_with_a_restore() {
    let space = Space::new();
    let desktop = &space.device;
    let library = desktop.library();
    let deck = desktop.add_deck(&library.algorithm, &library.template, "Deleted later");
    let card = desktop.add_card(&deck, &library.template, "graded");
    desktop.grade_at(&card, 1, 0);
    desktop.sync();
    let backup = space.server.backup();
    decks::delete_deck(&desktop.db, DeleteDeckData { id: deck.clone() }).expect("the deck is deleted");
    desktop.sync();
    let laptop = space.server.join(desktop);
    laptop.sync();

    space.server.restore(&backup, RestoreMode::Heal);
    assert!(is_told_to_pair_again(&space.server, &laptop));
    reattach(&laptop, &break_glass_code(&space), SERVER_URL);
    laptop.sync();

    assert!(laptop.deck(&deck).is_some(), "the restored space has the deck again");
    assert_eq!(laptop.reviews(&card), 1);
}

#[test]
fn a_rename_survives_the_templates_own_device_pairing_again_after_a_restore() {
    for is_first in [false, true] {
        let pair = pair();
        let a = pair.a();
        let backup = pair.space.server.backup();
        let late = pair.space.server.join(a);
        late.sync();
        let template = late.add_template("Named on the late device");
        for _ in 0..4 {
            late.transport.fault_on("/push", Fault::LoseReply);
        }
        late.engine.sync_now().expect_err("the push gets no reply");
        a.sync();
        a.rename_template(&template, "Renamed on A");
        a.sync();

        pair.space.server.restore(&backup, RestoreMode::Heal);
        if !is_first {
            a.sync();
        }
        assert!(is_told_to_pair_again(&pair.space.server, &late));
        reattach(&late, &break_glass_code(&pair.space), SERVER_URL);
        for _ in 0..2 {
            late.sync();
            a.sync();
        }

        let title = |device: &Device| device.text(&format!("SELECT title FROM templates WHERE id = '{template}'"));
        assert_eq!(
            [title(a), title(&late), title(&pair.witness())],
            ["Renamed on A"; 3],
            "the late device syncs first: {is_first}"
        );
    }
}

#[test]
fn a_rolled_back_file_that_forks_after_a_restore_takes_a_rename_of_its_template() {
    let pair = pair();
    let (a, b) = (pair.a(), &pair.b);
    let backup = pair.space.server.backup();
    let template = b.add_template("Named on B");
    let rolled_back = pair.space.server.copy(b);
    b.sync();
    a.sync();
    a.rename_template(&template, "Renamed on A");
    a.sync();
    pair.space.server.restore(&backup, RestoreMode::Heal);
    // B sends its template again at a new seq, so the restored space has no receipt for the seq the copy holds.
    b.sync();
    let old = b_id(&pair);

    for _ in 0..2 {
        rolled_back.sync();
        a.sync();
    }

    assert_ne!(
        rolled_back.state().expect("the device is enrolled").device_id,
        old,
        "the rolled-back file forks"
    );
    let title = |device: &Device| device.text(&format!("SELECT title FROM templates WHERE id = '{template}'"));
    assert_eq!([title(a), title(&rolled_back)], ["Renamed on A"; 2]);
}

#[test]
fn a_file_whose_copy_pushed_first_to_a_restored_space_forks_and_takes_the_copys_writes() {
    let pair = pair();
    let b = &pair.b;
    let backup = pair.space.server.backup();
    let copy = pair.space.server.copy(b);
    // B's own pushes reach further than the copy's will, so the copy's seqs are ones B has already seen consumed.
    for front in ["one", "two", "three"] {
        b.add_card(&pair.library.deck, &pair.library.template, front);
    }
    b.sync();
    let old = b_id(&pair);
    pair.space.server.restore(&backup, RestoreMode::Heal);
    let on_copy = copy.add_card(&pair.library.deck, &pair.library.template, "on the copy");
    copy.sync();

    for _ in 0..2 {
        b.sync();
    }

    assert_ne!(b_id(&pair), old, "B forks");
    assert!(b.has_card(&on_copy), "B takes the copy's card");
    let witness = pair.witness();
    assert!(witness.has_card(&on_copy));
    assert_eq!(
        witness.count("SELECT COUNT(*) FROM cards"),
        b.count("SELECT COUNT(*) FROM cards"),
        "B's own cards reach the space too"
    );
}

#[test]
fn rotated_tokens_make_every_device_pair_again_without_losing_a_write() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let card = a.add_card(&pair.library.deck, &pair.library.template, "rotated");
    a.sync();
    pair.b.sync();

    pair.space.server.restore_with(
        &backup,
        RestoreOptions {
            mode: RestoreMode::Heal,
            is_rotating_tokens: true,
        },
    );

    for device in [a, &pair.b] {
        assert!(is_told_to_pair_again(&pair.space.server, device));
        reattach(device, &break_glass_code(&pair.space), SERVER_URL);
        device.sync();
    }
    assert!(pair.witness().has_card(&card));
}

#[test]
fn a_re_attach_after_an_authoritative_restore_holds_then_converges() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let late = pair.space.server.join(a);
    late.sync();
    let lost = late.add_card(&pair.library.deck, &pair.library.template, "lost");
    late.sync();

    pair.space.server.restore(&backup, RestoreMode::Authoritative);
    accept(a);
    assert!(is_told_to_pair_again(&pair.space.server, &late));
    let code = a.engine.issue_pairing(None).expect("A issues a code").code;
    reattach(&late, &code, SERVER_URL);

    accept(&late);
    assert!(!late.has_card(&lost));
    assert_eq!(late.ids("cards"), a.ids("cards"));
}

#[test]
fn a_re_attach_records_the_url_its_code_came_through() {
    let pair = pair();
    pair.b.engine.detach().expect("B detaches");
    let code = pair.a().engine.issue_pairing(None).expect("A issues a code").code;

    reattach(&pair.b, &code, "https://moved.test");

    assert_eq!(
        pair.b.state().expect("B is enrolled").server_url.as_deref(),
        Some("https://moved.test")
    );
}

#[test]
fn a_restore_after_the_claim_is_applied_and_the_re_attach_finishes_on_the_claimed_device() {
    let pair = pair();
    let old = pair.b.state().expect("B is enrolled").device_id;
    pair.b.engine.detach().expect("B detaches");
    let code = pair.a().engine.issue_pairing(None).expect("A issues a code").code;
    let restored = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&restored);
    // WHY: the observer runs during `join`, before this function returns, so the server is still here.
    let server = &pair.space.server as *const crate::common::TestServer as usize;
    pair.b.transport.observe(move |request| {
        if request.method != Method::Get || !request.url.contains("/devices/") || flag.swap(true, Ordering::SeqCst) {
            return;
        }
        // SAFETY: `server` points at `pair.space.server`, which this `join` keeps alive.
        let server = unsafe { &*(server as *const crate::common::TestServer) };
        let backup = server.backup();
        server.restore(&backup, RestoreMode::Heal);
    });

    reattach(&pair.b, &code, SERVER_URL);

    let state = pair.b.state().expect("B is enrolled");
    assert_ne!(state.device_id, old, "the file finishes on the device the claim made");
    assert!(
        restored.load(Ordering::SeqCst),
        "the restore ran on the lookup after the claim"
    );
    assert_eq!(
        Some(pair.b.epoch()),
        pair.space
            .server
            .current_epoch(&format!("/v1/spaces/{}/", pair.space.space_id())),
        "the restore that landed after the claim was applied"
    );
    pair.b.sync();
}

#[test]
fn an_image_uploaded_after_the_backup_goes_up_again_even_when_the_first_check_fails() {
    let pair = pair();
    let a = pair.a();
    let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
    bytes.extend((64..128_u8).collect::<Vec<_>>());
    let image = add_attachment(
        &a.db,
        AddAttachmentData {
            bytes,
            width: None,
            height: None,
        },
    )
    .expect("the image is stored")
    .id;
    // The card reaches the space before the backup; its image goes up only after it.
    a.transport.fault_when(
        Method::Put,
        "/attachments/",
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    let card = a.add_card(
        &pair.library.deck,
        &pair.library.template,
        &format!("![x](attachment:{image})"),
    );
    a.engine.sync_now().expect("the upload waits out its backoff");
    let backup = pair.space.server.backup();
    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    a.sync();

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.transport.fault_on(
        "/attachments/missing",
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    a.engine.sync_now().expect_err("the first check fails");
    a.sync();

    let witness = pair.witness();
    assert!(witness.has_card(&card));
    assert!(
        witness.file(&image).is_some(),
        "A re-uploaded the bytes the backup lacked"
    );
    assert_eq!(a.count("SELECT is_checking_attachments FROM sync_state"), 0);
}

#[test]
fn an_entry_added_and_edited_while_the_server_was_down_keeps_its_edit() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let card = a.add_card(&pair.library.deck, &pair.library.template, "first draft");
    a.edit(&card, "fixed");

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();
    pair.b.sync();

    assert_eq!(
        (pair.b.card_front(&card), a.card_front(&card)),
        ("fixed".to_string(), "fixed".to_string()),
        "(on B, on A); outcomes of A's pushes: {:?}",
        pair.space.outcomes(a)
    );
}

#[test]
fn an_algorithm_added_and_renamed_while_the_server_was_down_keeps_its_name() {
    let pair = pair();
    let a = pair.a();
    let backup = pair.space.server.backup();
    let algorithm = a.add_algorithm("Mine");
    algorithms::update_algorithm(
        &a.db,
        UpdateAlgorithmData {
            id: algorithm.clone(),
            values: UpdateAlgorithmValues {
                title: "Mine, renamed".to_string(),
                content: algorithm_data("Mine").content,
                notes: None,
            },
        },
    )
    .expect("the algorithm is renamed");

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();
    pair.b.sync();

    let title = |device: &Device| device.text(&format!("SELECT title FROM algorithms WHERE id = '{algorithm}'"));
    assert_eq!(
        (title(&pair.b), title(a)),
        ("Mine, renamed".to_string(), "Mine, renamed".to_string()),
        "(on B, on A); outcomes of A's pushes: {:?}",
        pair.space.outcomes(a)
    );
}

#[test]
fn a_deck_moved_to_another_algorithm_while_the_server_was_down_brings_its_cards_memory() {
    let pair = pair();
    let a = pair.a();
    let other = a.add_other_algorithm("Other");
    a.sync();
    let backup = pair.space.server.backup();
    let card = a.add_card(&pair.library.deck, &pair.library.template, "after the backup");
    a.grade_at(&card, 1, -20 * DAY_MS);
    a.grade_at(&card, 2, -10 * DAY_MS);
    a.sync();
    pair.b.sync();
    // The move waits with the replayed memory of a card whose create the restored server lacks.
    a.update_deck(&pair.library.deck, "Spanish", &other, &pair.library.template);

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();
    pair.b.sync();

    let studied = |device: &Device| {
        let deck = device.deck(&pair.library.deck).expect("the deck exists");
        let memory = device.text(&format!(
            "SELECT CAST(stability AS TEXT) FROM cards WHERE id = '{card}'"
        ));
        (deck.algorithm_id, memory)
    };
    assert_eq!(studied(a).0, other);
    assert_eq!(studied(&pair.b), studied(a));
}

#[test]
fn a_template_deleted_after_a_restore_also_leaves_a_device_whose_re_bootstrap_passes_the_tombstone() {
    let pair = pair();
    let (a, b) = (pair.a(), &pair.b);
    let backup = pair.space.server.backup();
    let template = a.add_template("After the backup");
    a.sync();
    b.sync();
    pair.space.server.restore(&backup, RestoreMode::Heal);
    delete_template(&a.db, DeleteTemplateData { id: template.clone() }).expect("A deletes the template");
    a.sync();
    // B's re-bootstrap keeps the template, whose create its heal still has to push, and its cursor passes the tombstone.
    let device = b.state().expect("the device is enrolled").device_id;
    pair.space
        .server
        .backdate(device, 91 * u64::try_from(DAY_MS).expect("fits"));

    b.sync();

    let left = b.count(&format!("SELECT COUNT(*) FROM templates WHERE id = '{template}'"));
    assert_eq!(left, 0, "outcomes of B's pushes: {:?}", pair.space.outcomes(b));
}

#[test]
fn a_card_that_a_restore_brings_back_returns_to_the_device_that_made_it() {
    let pair = pair();
    let (a, b) = (pair.a(), &pair.b);
    let card = a.add_card(&pair.library.deck, &pair.library.template, "restored");
    a.grade_at(&card, 1, 0);
    a.sync();
    b.sync();
    let backup = pair.space.server.backup();
    // WHY: B goes back to this copy after it deletes the card, or its heal would push the delete again.
    let old_b = pair.space.server.copy(b);
    b.delete_card(&card);
    b.sync();
    let device = a.state().expect("the device is enrolled").device_id;
    pair.space
        .server
        .backdate(device, 91 * u64::try_from(DAY_MS).expect("fits"));
    a.sync();
    assert!(!a.has_card(&card), "the re-bootstrap removes the deleted card");

    pair.space.server.restore(&backup, RestoreMode::Heal);
    a.sync();
    old_b.sync();

    assert!(old_b.has_card(&card), "the restored space has the card again");
    assert!(a.has_card(&card), "a pull would leave out A's own card");
    assert_eq!(a.reviews(&card), 1);
}

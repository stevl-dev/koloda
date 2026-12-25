use std::sync::mpsc::channel;
use std::sync::Arc;
use std::time::Duration;

use koloda::app::init::seed_db;
use koloda::domain::attachments::SweepAttachmentsData;
use koloda::repo::attachments::sweep_attachments;
use koloda_sync::error::SyncError;
use koloda_sync::images::{ImageDownloads, ImagePolicy};
use koloda_sync::metered::Network;
use koloda_sync::pairing::ImportMode;
use koloda_sync::runner::{Budget, Event};
use koloda_sync::transport::Method;
use koloda_sync_proto::registry::Kind;
use koloda_sync_proto::transport::{ErrorCode, RestoreMode};
use tempfile::TempDir;

use crate::common::{error_reply, proxy_page, Device, Fault, Space, TestServer, SERVER_URL};
use crate::fixtures::{links, seed_data, seed_settings, Library};
use crate::runner_support::{channel_sink, wait_for, ManualTimer, PATIENCE, POLL, SILENT_FOR};

const ATTACHMENTS: &str = "/attachments/";
const DAY_MS: u64 = 24 * 60 * 60 * 1000;
// WHY: below an image of a few kilobytes, and below a library's snapshot.
const METERED: Network = Network {
    is_metered: true,
    bulk_limit_bytes: 2_000,
};

impl Device {
    /// Requests that move a file with `method`, faulted ones included. The list of ids the server misses is not one.
    fn transfers(&self, method: Method) -> usize {
        self.transport
            .sent()
            .iter()
            .filter(|request| request.method == method && request.url.contains(ATTACHMENTS))
            .filter(|request| !request.url.contains("/missing"))
            .count()
    }

    pub(crate) fn queued(&self) -> (usize, usize) {
        let status = self.engine.status().expect("status reads");
        (status.uploads, status.fetches)
    }
}

/// A library on the device, and a card in it linking `count` new images of `len` bytes.
struct Linked {
    library: Library,
    card: String,
    images: Vec<String>,
}

fn card_with_images(device: &Device, count: u64, len: usize) -> Linked {
    let library = device.library();
    let images: Vec<String> = (0..count).map(|seed| device.add_image(seed, len)).collect();
    let linked: Vec<&str> = images.iter().map(String::as_str).collect();
    let card = device.add_card(&library.deck, &library.template, &links(&linked));
    Linked { library, card, images }
}

/// The sweep every app start runs, a day or more after the card files were stored.
fn start_app_a_day_later(device: &Device) {
    sweep_attachments(
        &device.db,
        SweepAttachmentsData {
            created_before: i64::MAX,
        },
    )
    .expect("the sweep runs");
}

#[test]
fn an_image_inserted_on_one_device_arrives_on_another() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 1, 2_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    let (sink, events) = channel_sink();

    b.engine
        .start_runner(sink, Arc::new(ManualTimer::default()))
        .expect("the runner starts");
    let event = wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));

    assert_eq!(event, Event::AttachmentsFetched { ids: images.clone() });
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
    assert_eq!(a.transfers(Method::Put), 1, "A uploads the image once");
    assert_eq!(a.queued(), (0, 0));
}

#[test]
fn the_host_hears_of_a_synced_card_while_its_image_downloads() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 1, 2_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    let (reached, on_reached) = channel();
    let (resume, on_resume) = channel::<()>();
    let mut is_first = true;
    b.transport.observe(move |request| {
        if is_first && request.method == Method::Get && request.url.contains(ATTACHMENTS) {
            is_first = false;
            reached.send(()).expect("the test listens");
            on_resume.recv().expect("the test resumes the fetch");
        }
    });
    let (sink, events) = channel_sink();
    let timer = ManualTimer::default();

    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    on_reached.recv().expect("B fetches the image");
    let while_fetching: Vec<Event> = events.try_iter().collect();
    resume.send(()).expect("the fetch resumes");
    timer.wait_for_sleep(POLL);
    let after_fetch: Vec<Event> = events.try_iter().collect();

    let told_cards = |events: &[Event]| {
        events
            .iter()
            .filter(|event| matches!(event, Event::Changed { kinds } if kinds.contains(&Kind::Cards)))
            .count()
    };
    assert_eq!(
        told_cards(&while_fetching),
        1,
        "the card reached the host before its image did"
    );
    assert!(
        !after_fetch.iter().any(|event| matches!(event, Event::Changed { .. })),
        "the cycle tells the host of each kind once: {after_fetch:?}"
    );
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
}

#[test]
fn an_image_in_a_card_written_before_enrollment_reaches_a_joiner() {
    let mut images = Vec::new();
    let space = Space::with(|device| images = card_with_images(device, 1, 2_000).images);
    space.device.engine.sync_now().expect("the creator backfills");
    let b = space.server.join(&space.device);

    b.engine.sync_now().expect("B bootstraps");

    assert_eq!(b.file(&images[0]), space.device.file(&images[0]));
}

#[test]
fn a_re_bootstrap_fetches_the_images_of_the_cards_it_brings() {
    let space = Space::new();
    let a = &space.device;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    b.engine.sync_now().expect("B syncs");
    let a_id = a.state().expect("A is enrolled").device_id;
    space.server.backdate(a_id, 91 * DAY_MS);
    let images = card_with_images(&b, 1, 2_000).images;
    b.engine.sync_now().expect("B pushes the card and uploads its image");

    a.engine.sync_now().expect("A re-bootstraps");

    let opened = a
        .transport
        .sent()
        .iter()
        .any(|request| request.url.ends_with("/bootstrap"));
    assert!(opened, "A came back through a re-bootstrap");
    assert_eq!(a.file(&images[0]), b.file(&images[0]), "the snapshot queued the fetch");
    assert_eq!(a.queued(), (0, 0));
}

#[test]
fn an_image_in_a_used_file_reaches_the_space_through_add() {
    let server = TestServer::new();
    let a = server.device();
    a.engine
        .create_space(SERVER_URL, &server.setup_token, "Study", "Laptop")
        .expect("A creates the space");
    let b = server.device();
    seed_db(&b.db, seed_data(100)).expect("B starts fresh");
    let images = card_with_images(&b, 1, 2_000).images;
    let code = a.engine.issue_pairing(None).expect("a code is issued").code;
    b.engine
        .join(SERVER_URL, &code, "Phone", seed_settings())
        .expect("B claims the code");

    b.engine.import(ImportMode::Add).expect("B adds its rows");
    b.engine.sync_now().expect("B syncs");
    a.engine.sync_now().expect("A pulls B's rows");

    assert_eq!(a.file(&images[0]), b.file(&images[0]));
}

#[test]
fn an_image_both_devices_hold_moves_once() {
    let space = Space::new();
    let a = &space.device;
    let Linked { library, images, .. } = card_with_images(a, 1, 2_000);
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    assert_eq!(b.add_image(0, 2_000), images[0], "B inserted the same file");

    b.engine.sync_now().expect("B bootstraps");
    b.add_card(&library.deck, &library.template, &links(&[&images[0]]));
    b.engine.sync_now().expect("B pushes its card");

    assert_eq!(a.transfers(Method::Put), 1);
    assert_eq!(b.transfers(Method::Put), 0, "the server already holds B's image");
    assert_eq!(b.transfers(Method::Get), 0, "B already holds A's image");
}

#[test]
fn a_device_that_pulls_before_the_upload_fetches_after_its_backoff() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 1, 2_000).images;
    a.transport.fault_when(
        Method::Put,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    let refused = a.engine.sync_now();
    let deferred = a.queued();
    let b = space.server.join(a);

    b.engine.sync_now().expect("B syncs");
    let waiting = (b.file(&images[0]), b.queued());
    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    a.engine.sync_now().expect("A uploads");
    b.engine.sync_now().expect("B syncs before its backoff ends");
    let before_backoff = b.file(&images[0]);
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    b.engine.sync_now().expect("B syncs after its backoff");

    assert!(refused.is_ok(), "a server fault on an upload does not stop the cycle");
    assert_eq!(deferred, (1, 0), "the upload waits out its backoff");
    assert_eq!(waiting, (None, (0, 1)), "B's fetch waits");
    assert_eq!(a.queued(), (0, 0));
    assert_eq!(before_backoff, None);
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
    assert_eq!(b.transfers(Method::Get), 2);
}

#[test]
fn a_fetch_waiting_for_an_upload_wakes_the_runner_when_its_wait_ends() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 1, 2_000).images;
    a.transport.fault_when(
        Method::Put,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    a.engine.sync_now().expect("A's upload waits out its backoff");
    let b = space.server.join(a);
    b.transport.serve_events();
    let timer = ManualTimer::default();
    let (sink, events) = channel_sink();
    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    timer.wait_for_sleep(SILENT_FOR);
    let (cycle, cycle_starts) = channel();
    b.transport.observe(move |request| {
        if request.url.contains("/devices/") {
            let _sent = cycle.send(()).is_ok();
        }
    });

    // WHY: the runner's first cycle, whose fetch was answered `404`, may end before the socket opens; a nudge runs one
    // that ends with it open, so the runner would otherwise wait for the five-minute poll.
    b.engine.nudge();
    cycle_starts
        .recv_timeout(Duration::from_secs(20))
        .expect("the nudge starts a cycle");
    // WHY: below the one-minute poll the runner takes without the socket, by the time the cycles have run.
    let slept = timer.wait_for_sleep_within(Duration::from_secs(30)..=Duration::from_millis(59_999));
    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    a.engine.sync_now().expect("A uploads the image");
    // WHY: the queue keeps wall-clock times, which the manual timer does not move.
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    timer.advance(slept);
    let fetched = wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));

    assert_eq!(fetched, Event::AttachmentsFetched { ids: images.clone() });
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
}

#[test]
fn a_fetch_waiting_for_an_upload_runs_once_another_device_uploads_it() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 1, 2_000).images;
    a.transport.fault_when(
        Method::Put,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    a.engine.sync_now().expect("A's upload waits out its backoff");
    let b = space.server.join(a);
    b.transport.serve_events();
    let timer = ManualTimer::default();
    let (sink, events) = channel_sink();
    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    timer.wait_for_sleep(SILENT_FOR);
    let waiting = b.queued();

    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    a.engine.sync_now().expect("A uploads the image");
    let fetched = wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));

    assert_eq!(waiting, (0, 1), "B's first fetch was answered `404` and waits");
    assert_eq!(
        fetched,
        Event::AttachmentsFetched { ids: images.clone() },
        "the upload's nudge released the fetch, with no time passing"
    );
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
}

#[test]
fn an_upload_nudge_between_a_fetchs_404_and_its_wait_releases_it_once_the_cycle_ends() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 1, 2_000).images;
    a.transport.fault_when(
        Method::Put,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    a.engine.sync_now().expect("A's upload waits out its backoff");
    let b = space.server.join(a);
    b.transport.serve_events();
    let timer = ManualTimer::default();
    let (sink, events) = channel_sink();
    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    timer.wait_for_sleep(SILENT_FOR);
    let (noted, uploads_noted) = channel();
    b.engine
        .on_upload_noted(move || {
            let _sent = noted.send(()).is_ok();
        })
        .expect("the hook is set");
    // WHY: B's second fetch is answered `404` and that reply waits; A uploads meanwhile, and the reply arrives only
    // once B's socket has noted the upload, so the nudge lands inside B's cycle before the fetch is deferred.
    let (held, reply_held) = channel();
    let (go, reply_goes) = channel::<()>();
    b.transport.fault_when(
        Method::Get,
        ATTACHMENTS,
        Fault::Then(Box::new(move || {
            held.send(()).expect("the test waits for the held reply");
            reply_goes.recv().expect("the test lets the reply arrive");
        })),
    );
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    b.engine.nudge();

    reply_held.recv_timeout(PATIENCE).expect("B fetches again");
    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    a.engine.sync_now().expect("A uploads the image");
    uploads_noted
        .recv_timeout(PATIENCE)
        .expect("B's socket notes the upload");
    go.send(()).expect("the held reply arrives");
    let fetched = wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));

    assert_eq!(
        fetched,
        Event::AttachmentsFetched { ids: images.clone() },
        "the nudge noted during the cycle released the fetch it deferred, with no time passing"
    );
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
}

/// A device that joined and bootstrapped, whose fetches of the card's images got no reply, so they are still due.
fn due_fetches(space: &Space, count: u64) -> Device {
    card_with_images(&space.device, count, 8_000);
    space.device.engine.sync_now().expect("A syncs");
    let b = space.server.join(&space.device);
    // WHY: a fetch with no reply after its retries ends the cycle's transfers, and only that one waits its backoff.
    for _ in 0..4 {
        b.transport.fault_when(Method::Get, ATTACHMENTS, Fault::LoseReply);
    }
    b.engine.sync_now().expect_err("B's first fetch gets no reply");
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    b
}

#[test]
fn a_fetch_a_spent_metered_allowance_holds_waits_for_the_host_not_for_its_due_time() {
    let space = Space::new();
    let b = due_fetches(&space, 2);
    b.engine.set_network(METERED).expect("the network is set");
    let timer = ManualTimer::default();
    let (sink, _events) = channel_sink();

    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    timer.wait_for_sleep(POLL);

    let status = b.engine.status().expect("the status reads");
    assert!(status.metered.is_some(), "the allowance is spent");
    assert_eq!(
        status.fetches, 1,
        "the held fetch is still due, and the runner idles at the poll"
    );
}

#[test]
fn a_due_fetch_does_not_wake_the_runner_while_a_bootstrap_waits_on_a_metered_network() {
    let space = Space::new();
    let b = due_fetches(&space, 1);
    let b_id = b.state().expect("B is enrolled").device_id;
    space.server.backdate(b_id, 91 * DAY_MS);
    b.engine.set_network(METERED).expect("the network is set");
    let timer = ManualTimer::default();
    let (sink, _events) = channel_sink();

    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    timer.wait_for_sleep(POLL);

    let status = b.engine.status().expect("the status reads");
    assert!(status.metered.is_some(), "the re-bootstrap waits");
    assert_eq!(
        status.fetches, 1,
        "the due fetch did not run, and the runner idles at the poll"
    );
}

#[test]
fn not_on_mobile_data_holds_fetches_on_a_metered_network_until_another_network() {
    let space = Space::new();
    let b = due_fetches(&space, 1);
    b.engine
        .set_image_downloads(ImageDownloads {
            policy: ImagePolicy::Unmetered,
            media_policy: ImagePolicy::Unmetered,
            is_metered: true,
        })
        .expect("the policy is set");
    let fetches_before = b.transfers(Method::Get);
    let timer = ManualTimer::default();
    let (sink, events) = channel_sink();

    b.engine
        .start_runner(sink, Arc::new(timer.clone()))
        .expect("the runner starts");
    timer.wait_for_sleep(POLL);
    let while_metered = (b.transfers(Method::Get), b.queued());
    b.engine
        .set_image_downloads(ImageDownloads {
            policy: ImagePolicy::Unmetered,
            media_policy: ImagePolicy::Unmetered,
            is_metered: false,
        })
        .expect("the network changes");
    wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));

    assert_eq!(
        while_metered,
        (fetches_before, (0, 1)),
        "the held fetch neither ran nor woke the runner before the poll"
    );
    assert_eq!(b.queued(), (0, 0), "an unmetered network runs it at once");
}

#[test]
fn when_shown_fetches_only_the_images_a_shown_card_asks_for_and_uploads_still_go() {
    let space = Space::new();
    let a = &space.device;
    let when_shown = ImageDownloads {
        policy: ImagePolicy::WhenShown,
        media_policy: ImagePolicy::WhenShown,
        is_metered: true,
    };
    a.engine.set_image_downloads(when_shown).expect("A's policy is set");
    let images = card_with_images(a, 2, 2_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    b.engine.set_image_downloads(when_shown).expect("B's policy is set");

    b.engine.sync_now().expect("B syncs");
    let before_asking = b.transfers(Method::Get);
    b.engine
        .request_images(vec![images[0].clone()])
        .expect("a shown card asks for its image");
    b.engine.sync_now().expect("B syncs again");

    assert_eq!(a.transfers(Method::Put), 2, "A uploads whatever its policy");
    assert_eq!(before_asking, 0, "no image downloads until a card asks");
    assert_eq!(b.file(&images[0]), a.file(&images[0]));
    assert_eq!(b.file(&images[1]), None);
    assert_eq!(b.queued(), (0, 1), "the image no card asked for still waits");
}

#[test]
fn an_image_the_server_fails_on_waits_and_the_others_arrive_that_cycle() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 3, 2_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    b.transport.fault_when(
        Method::Get,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );

    b.engine.sync_now().expect("B's cycle goes on past the failed fetch");

    let arrived = images.iter().filter(|id| b.file(id).is_some()).count();
    assert_eq!(arrived, 2, "the other images arrive that cycle");
    assert_eq!(b.queued(), (0, 1), "the failed fetch waits for its retry");
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");
    b.engine.sync_now().expect("B syncs after the backoff");
    assert!(images.iter().all(|id| b.file(id).is_some()));
}

#[test]
fn a_file_that_never_gets_a_reply_does_not_keep_the_others_waiting() {
    for method in [Method::Put, Method::Get] {
        let space = Space::new();
        let a = &space.device;
        let mut images = card_with_images(a, 3, 2_000).images;
        // WHY: the queue goes by due time and id, so the lowest id is the one every cycle would start with.
        images.sort();
        let b = if method == Method::Get {
            a.engine.sync_now().expect("A syncs");
            Some(space.server.join(a))
        } else {
            None
        };
        let device = b.as_ref().unwrap_or(a);
        for _ in 0..40 {
            device
                .transport
                .fault_when(method, &format!("{ATTACHMENTS}{}", images[0]), Fault::LoseReply);
        }

        let first = device.engine.sync_now();
        let left_after_first = device.queued();
        let second = device.engine.sync_now();

        assert!(
            matches!(first, Err(SyncError::Transport { .. })),
            "{method:?}: no reply ends the cycle's transfers: {first:?}"
        );
        let total = |(uploads, fetches): (usize, usize)| uploads + fetches;
        assert_eq!(
            total(left_after_first),
            3,
            "{method:?}: nothing else moved in that cycle"
        );
        assert!(second.is_ok(), "{method:?}: only the slow file waits: {second:?}");
        assert_eq!(
            total(device.queued()),
            1,
            "{method:?}: the others moved in the next cycle"
        );
    }
}

#[test]
fn an_upload_a_proxy_refuses_waits_and_a_proxy_that_cannot_reach_the_server_ends_the_transfers() {
    // WHY: `call` retries a reply that is not a sync reply with the same bytes before it gives up.
    const ATTEMPTS: usize = 4;
    let cases = [("413", 413, true, 2), ("502", 502, false, 0)];
    for (name, status, is_cycle_ok, uploaded) in cases {
        let space = Space::new();
        let a = &space.device;
        let images = card_with_images(a, 3, 2_000).images;
        for _ in 0..ATTEMPTS {
            a.transport
                .fault_when(Method::Put, ATTACHMENTS, Fault::Reply(proxy_page(status)));
        }

        let synced = a.engine.sync_now();

        assert_eq!(synced.is_ok(), is_cycle_ok, "{name}: {synced:?}");
        assert_eq!(a.queued(), (3 - uploaded, 0), "{name}: the refused upload stays queued");
        let witness = space.server.join(a);
        witness.engine.sync_now().expect("the witness syncs");
        let arrived = images.iter().filter(|id| witness.file(id).is_some()).count();
        assert_eq!(arrived, uploaded, "{name}: the other images went up that cycle");
    }
}

#[test]
fn an_image_swept_before_its_upload_is_never_sent() {
    let space = Space::new();
    let a = &space.device;
    let card = card_with_images(a, 1, 2_000).card;
    a.transport.fault_when(
        Method::Put,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    a.engine.sync_now().expect("the upload waits out its backoff");
    a.edit_card(&card, "no image");
    start_app_a_day_later(a);
    a.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");

    a.engine.sync_now().expect("A syncs");

    assert_eq!(a.transfers(Method::Put), 1, "only the refused upload was sent");
    assert_eq!(a.queued(), (0, 0));
}

/// Restores the backup in place of every device's data, up to where the device deleted its rows and has yet to
/// download the space's.
fn accept_a_restore(space: &Space, backup: &TempDir) {
    space.server.restore(backup, RestoreMode::Authoritative);
    let device = &space.device;
    device.engine.sync_now().expect_err("the restore waits for the user");
    device.engine.accept_restore().expect("the user continues");
}

#[test]
fn an_app_restarted_while_a_restored_space_downloads_keeps_the_only_copy_of_an_image() {
    let space = Space::new();
    let a = &space.device;
    let library = a.library();
    let image = a.add_image(1, 2_000);
    a.transport.fault_when(
        Method::Put,
        ATTACHMENTS,
        Fault::Reply(error_reply(500, ErrorCode::Internal)),
    );
    a.add_card(&library.deck, &library.template, &links(&[&image]));
    a.engine.sync_now().expect("the card goes up, its image waits");
    accept_a_restore(&space, &space.server.backup());

    start_app_a_day_later(a);
    a.engine.sync_now().expect("the download ends");

    assert!(a.file(&image).is_some(), "the image is still on this device");
    let witness = space.server.join(a);
    witness.engine.sync_now().expect("another device syncs");
    assert!(witness.file(&image).is_some(), "and reaches the others");
}

#[test]
fn an_app_restarted_while_a_restored_space_downloads_fetches_no_image_it_already_had() {
    let space = Space::new();
    let a = &space.device;
    let Linked { images, .. } = card_with_images(a, 3, 2_000);
    a.engine.sync_now().expect("A syncs");
    accept_a_restore(&space, &space.server.backup());

    start_app_a_day_later(a);
    a.engine.sync_now().expect("the download ends");

    assert!(images.iter().all(|image| a.file(image).is_some()));
    assert_eq!(a.transfers(Method::Get), 0, "the images were on this device all along");

    // Once the space is here, a start sweeps again.
    let unused = a.add_image(9, 2_000);
    start_app_a_day_later(a);
    assert!(a.file(&unused).is_none(), "no card uses it");
}

#[test]
fn an_app_restarted_after_replace_fetches_no_image_it_already_had() {
    let space = Space::new();
    let a = &space.device;
    let Linked { images, .. } = card_with_images(a, 3, 2_000);
    a.engine.sync_now().expect("A syncs");
    let b = space.server.device();
    seed_db(&b.db, seed_data(100)).expect("B starts fresh");
    card_with_images(&b, 3, 2_000);
    let code = a.engine.issue_pairing(None).expect("a code is issued").code;
    b.engine
        .join(SERVER_URL, &code, "Phone", seed_settings())
        .expect("B claims the code");
    b.engine.import(ImportMode::Replace).expect("B replaces its rows");

    start_app_a_day_later(&b);
    b.engine.sync_now().expect("the download ends");

    assert!(images.iter().all(|image| b.file(image).is_some()));
    assert_eq!(b.transfers(Method::Get), 0, "the images were on this device all along");
}

#[test]
fn a_trigger_during_transfers_hands_the_rest_to_the_next_cycle() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 2, 2_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    let (reached, on_reached) = channel();
    let (resume, on_resume) = channel::<()>();
    let mut is_first = true;
    b.transport.observe(move |request| {
        if is_first && request.method == Method::Get && request.url.contains(ATTACHMENTS) {
            is_first = false;
            reached.send(()).expect("the test listens");
            on_resume.recv().expect("the test resumes the fetch");
        }
    });
    let (sink, events) = channel_sink();

    b.engine
        .start_runner(sink, Arc::new(ManualTimer::default()))
        .expect("the runner starts");
    on_reached.recv().expect("B fetches its first image");
    b.engine.nudge();
    resume.send(()).expect("the fetch resumes");
    let first = wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));
    let second = wait_for(&events, |event| matches!(event, Event::AttachmentsFetched { .. }));

    let mut fetched = Vec::new();
    for event in [first, second] {
        let ids = match event {
            Event::AttachmentsFetched { ids } => ids,
            _ => Vec::new(),
        };
        assert_eq!(ids.len(), 1, "each cycle fetches one image");
        fetched.extend(ids);
    }
    fetched.sort();
    let mut expected = images.clone();
    expected.sort();
    assert_eq!(
        fetched, expected,
        "the next cycle fetches the rest without waiting for the poll"
    );
}

#[test]
fn a_tick_whose_transfers_a_trigger_cut_short_is_not_done() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 2, 2_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    let (reached, on_reached) = channel();
    let (resume, on_resume) = channel::<()>();
    let mut is_first = true;
    b.transport.observe(move |request| {
        if is_first && request.method == Method::Get && request.url.contains(ATTACHMENTS) {
            is_first = false;
            reached.send(()).expect("the test listens");
            on_resume.recv().expect("the test resumes the fetch");
        }
    });
    let budget = Budget {
        wall: std::time::Duration::from_secs(60),
        body_bytes: usize::MAX,
    };

    let first = std::thread::scope(|scope| {
        let ticking = scope.spawn(|| b.engine.tick(budget));
        on_reached.recv().expect("B fetches its first image");
        b.engine.nudge();
        resume.send(()).expect("the fetch resumes");
        ticking.join().expect("the tick returns")
    })
    .expect("the tick runs");
    let held_after_first = images.iter().filter(|id| b.file(id).is_some()).count();
    let second = b.engine.tick(budget).expect("the tick runs");

    assert_eq!(
        held_after_first, 1,
        "the trigger stopped the transfers after the first image"
    );
    assert!(!first.is_done, "the second image is still due");
    assert!(second.is_done);
    assert!(images.iter().all(|id| b.file(id).is_some()));
}

#[test]
fn a_tick_stops_between_transfers_once_its_bytes_are_spent() {
    let space = Space::new();
    let a = &space.device;
    let images = card_with_images(a, 2, 8_000).images;
    a.engine.sync_now().expect("A syncs");
    let b = space.server.join(a);
    // WHY: a fetch with no reply after its retries ends the cycle's transfers, so both images wait for the ticks.
    for _ in 0..4 {
        b.transport.fault_when(Method::Get, ATTACHMENTS, Fault::LoseReply);
    }
    b.engine.sync_now().expect_err("B's first fetch gets no reply");
    b.execute("UPDATE sync_attachment_queue SET next_attempt_at = 0");

    let first = b
        .engine
        .tick(Budget {
            wall: std::time::Duration::from_secs(60),
            body_bytes: 6_000,
        })
        .expect("the tick runs");
    let held_after_first = images.iter().filter(|id| b.file(id).is_some()).count();
    let second = b
        .engine
        .tick(Budget {
            wall: std::time::Duration::from_secs(60),
            body_bytes: usize::MAX,
        })
        .expect("the tick runs");

    assert!(!first.is_done);
    assert_eq!(held_after_first, 1, "the second image waits for the next tick");
    assert!(second.is_done);
    assert!(images.iter().all(|id| b.file(id).is_some()));
}

#[test]
fn an_upload_the_space_has_no_room_for_waits_then_goes_once_the_space_has_room() {
    let space = Space::new();
    let a = &space.device;
    let server = space.server.server();
    server.set_quota(space.space_id(), Some(1)).expect("the quota is set");
    card_with_images(a, 1, 2_000);

    a.engine.sync_now().expect("the cycle ends without an error");
    assert_eq!(a.queued(), (1, 0), "the upload stays queued");
    a.engine.sync_now().expect("A syncs again");
    assert_eq!(a.transfers(Method::Put), 1, "the upload waits before it tries again");

    server.set_quota(space.space_id(), None).expect("the quota is lifted");
    a.engine.sync_now().expect("A syncs once the space has room");

    assert_eq!(a.queued(), (0, 0), "the upload goes without waiting out its backoff");
    assert_eq!(a.transfers(Method::Put), 2);
}

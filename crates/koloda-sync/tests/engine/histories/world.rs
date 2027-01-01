//! One space, its three devices, and the random steps they take.

use std::mem;
use std::sync::{Arc, Mutex};

use koloda::app::db::Database;
use koloda::repo::sync::join::JoinMode;
use koloda_server::quota::Storage;
use koloda_sync::error::SyncError;
use koloda_sync_proto::registry::{Kind, FIRST_SCHEMA};
use koloda_sync_proto::transport::{IssuePairing, Pairing, RestoreMode};
use tempfile::TempDir;

use super::journal::Journal;
use super::writes::{ids, Rng};
use super::Faults;
use crate::common::{copy_file, proxy_page, Device, Fault, MemorySecrets, Space, SERVER_URL};
use crate::fixtures::{seed_data, seed_settings};

pub const DEVICES: usize = 3;
const STALE_MS: u64 = 91 * 24 * 60 * 60 * 1000;
/// WHY: a few rounds suffice, so a row that still moves after these never settles.
const SETTLE_ROUNDS: usize = 14;

/// This and the next six are each fault's share of the steps, in percent.
const LOST_REPLIES: usize = 6;
const CRASH: usize = 5;
const OLD_COPY: usize = 5;
const REATTACH: usize = 4;
const RESTORE: usize = 4;
const QUOTA: usize = 5;
const COLLECTION: usize = 3;

/// The kinds whose schema the histories raise.
const RAISED_KINDS: [Kind; 3] = [Kind::Decks, Kind::Entries, Kind::Cards];

pub struct World {
    space: Space,
    joined: Vec<Device>,
    old_files: Vec<(usize, Device)>,
    backup: Option<(TempDir, u32)>,
    raised: u32,
    rng: Rng,
    faults: Faults,
    traced: Option<usize>,
    pub journal: Journal,
    pub log: Vec<String>,
}

impl World {
    pub fn new(seed: u64, faults: Faults, traced: Option<usize>) -> World {
        let space = Space::with(|device| {
            koloda::app::init::seed_db(&device.db, seed_data(100)).expect("the first run seeds");
            let library = device.library();
            device.add_card(&library.deck, &library.template, "before enrolling");
        });
        let mut world = World {
            space,
            joined: Vec::new(),
            old_files: Vec::new(),
            backup: None,
            raised: FIRST_SCHEMA,
            rng: Rng::new(seed),
            faults,
            traced,
            journal: Journal::default(),
            log: Vec::new(),
        };
        world.set_schemas(FIRST_SCHEMA);
        world.space.device.engine.sync_now().expect("the creator syncs");
        world.journal.record_all(&world.space.device.db);
        for _ in 1..DEVICES {
            let joiner = world.space.server.join(&world.space.device);
            joiner.engine.sync_now().expect("a joiner syncs");
            world.joined.push(joiner);
        }
        world
    }

    pub fn device(&self, index: usize) -> &Device {
        index
            .checked_sub(1)
            .map_or(&self.space.device, |joined| self.joined.get(joined).expect("a device"))
    }

    fn replace(&mut self, index: usize, device: Device) -> Device {
        let held = match index.checked_sub(1) {
            None => &mut self.space.device,
            Some(joined) => self.joined.get_mut(joined).expect("a device"),
        };
        mem::replace(held, device)
    }

    fn relaunch(&mut self, index: usize) {
        let relaunched = self.space.server.relaunch(self.device(index));
        self.replace(index, relaunched);
    }

    // WHY: one version at a time, as the server's `write-schema` command raises a kind; a device then also passes
    // through the schemas between, where a space writes some of its groups and not others.
    fn set_schemas(&self, raised: u32) {
        for kind in RAISED_KINDS {
            self.space.set_schema(kind, raised.min(kind.spec().schema));
        }
    }

    fn note(&mut self, text: impl Into<String>) {
        self.log.push(text.into());
    }

    /// WHY: issued by the raw client, whose record every backup of the space holds; a device's own may be gone.
    fn pairing_code(&self) -> String {
        let (status, reply) = self.space.server.post::<_, Pairing>(
            &format!("/v1/spaces/{}/pairings", self.space.space_id()),
            Some(&self.space.raw.token),
            &IssuePairing::default(),
        );
        assert_eq!(status, 200, "the raw client issues a code: {:?}", reply.error);
        reply.ok.expect("a pairing code").code
    }

    fn sync(&mut self, index: usize) -> Result<(), SyncError> {
        let result = self.device(index).engine.sync_now().map(|_| ());
        match &result {
            Err(SyncError::PairAgain | SyncError::Revoked | SyncError::Detached) => self.reattach(index),
            Err(error) => self.note(format!("  sync {index}: {error:?}")),
            Ok(()) => {}
        }
        result
    }

    fn reattach(&mut self, index: usize) {
        let code = self.pairing_code();
        match self
            .device(index)
            .engine
            .join(SERVER_URL, &code, "Again", seed_settings())
        {
            Ok(joined) => {
                assert_eq!(joined.mode, JoinMode::Reattach);
                self.note(format!("  re-attached {index}"));
            }
            Err(error) => self.note(format!("  re-attach of {index} failed: {error:?}")),
        }
    }

    pub fn step(&mut self) {
        let index = self.rng.below(DEVICES);
        self.take_step(index);
        if let Some(traced) = self.traced {
            self.trace(traced);
        }
    }

    fn take_step(&mut self, index: usize) {
        let roll = self.rng.below(100);
        let mut edge = 0;
        let mut takes = |percent: usize| {
            edge += percent;
            roll < edge
        };
        let old_copy = if self.faults == Faults::Every { OLD_COPY } else { 0 };
        if takes(LOST_REPLIES) {
            self.lose_replies(index);
        } else if takes(CRASH) {
            let at = self.rng.below(7);
            self.crash(index, at);
        } else if takes(old_copy) {
            self.copy_or_go_back(index);
        } else if takes(REATTACH) {
            self.detach(index);
        } else if takes(RESTORE) {
            self.back_up_or_restore();
        } else if takes(QUOTA) {
            let is_full = self.rng.chance(50);
            self.space.server.restart_with(Storage {
                min_free_disk: if is_full { u64::MAX } else { 0 },
                ..Storage::default()
            });
            self.note(format!("space is full: {is_full}"));
        } else if takes(COLLECTION) {
            self.go_stale(index);
        } else if self.raised < newest_schema() && self.rng.chance(4) {
            self.raised += 1;
            self.set_schemas(self.raised);
            self.note(format!("schemas are raised to {}", self.raised));
        } else if self.rng.chance(35) {
            if self.rng.chance(30) {
                self.sync_with_writes(index);
            } else {
                self.note(format!("sync {index}"));
                drop(self.sync(index));
            }
        } else {
            let mut rng = self.rng.split();
            let done = self
                .journal
                .write(&self.device(index).db, &mut rng, &format!("d{index}"));
            self.note(format!("{index}: {done:?}"));
        }
    }

    fn lose_replies(&mut self, index: usize) {
        let route = *self
            .rng
            .pick(&["/push", "/pull", "/devices", "/bootstrap", "/receipts", ""]);
        // WHY: the client retries within the cycle, and gives up after four lost replies.
        let times = *self.rng.pick(&[1, 4, 5]);
        for _ in 0..times {
            self.device(index).transport.fault_on(route, Fault::LoseReply);
        }
        self.note(format!("sync {index} losing {times} replies at {route:?}"));
        drop(self.sync(index));
        // WHY: a new engine has a new transport, without the faults that no request met.
        self.relaunch(index);
    }

    /// Kills the app before the reply to request `at` arrives: the file as it was before the server handled that
    /// request takes the device's place.
    fn crash(&mut self, index: usize, at: usize) {
        let device = self.device(index);
        let slot: Arc<Mutex<Option<(Database, MemorySecrets)>>> = Arc::default();
        let (db, secrets, held) = (device.db.clone(), Arc::clone(&device.secrets), Arc::clone(&slot));
        let mut seen = 0;
        device.transport.observe(move |_| {
            if seen == at {
                *held.lock().expect("slot") = Some((copy_file(&db), secrets.copy()));
            }
            seen += 1;
        });
        for _ in 0..at {
            device.transport.fault(Fault::Then(Box::new(|| {})));
        }
        device.transport.fault(Fault::LoseReply);
        // WHY: the engine still runs, so nothing it sends after the crash may reach the server.
        for _ in 0..40 {
            device.transport.fault(Fault::Reply(proxy_page(502)));
        }
        drop(device.engine.sync_now());
        let state = slot.lock().expect("slot").take();
        if let Some((db, secrets)) = state {
            let crashed = self.space.server.device_on(db, Arc::new(secrets));
            self.replace(index, crashed);
            self.note(format!("crash {index} at request {at}"));
        } else {
            self.relaunch(index);
            self.note(format!("sync {index}"));
        }
    }

    fn copy_or_go_back(&mut self, index: usize) {
        if self.old_files.is_empty() || self.rng.chance(50) {
            let copy = self.space.server.copy(self.device(index));
            self.old_files.push((index, copy));
            self.note(format!("copy {index}"));
        } else {
            let at = self.rng.below(self.old_files.len());
            let (index, copy) = self.old_files.swap_remove(at);
            self.replace(index, copy);
            self.note(format!("{index} goes back to its old copy"));
        }
    }

    fn detach(&mut self, index: usize) {
        self.note(format!("detach {index}"));
        if self.device(index).engine.detach().is_err() {
            return;
        }
        for _ in 0..self.rng.below(4) {
            let mut rng = self.rng.split();
            let done = self
                .journal
                .write(&self.device(index).db, &mut rng, &format!("d{index}"));
            self.note(format!("  {index} detached: {done:?}"));
        }
        self.reattach(index);
    }

    fn back_up_or_restore(&mut self) {
        if let Some((backup, raised)) = self.backup.take() {
            self.space.server.restore(&backup, RestoreMode::Heal);
            self.raised = raised;
            self.note(format!("restore, at schema {raised}"));
        } else {
            self.backup = Some((self.space.server.backup(), self.raised));
            self.note("backup");
        }
    }

    fn go_stale(&mut self, index: usize) {
        if let Some(state) = self.device(index).state() {
            self.space.server.backdate(state.device_id, STALE_MS);
        }
        let collected = self.space.server.server().collect_garbage();
        self.note(format!("{index} goes stale, collection: {}", collected.is_ok()));
    }

    fn sync_with_writes(&mut self, index: usize) {
        let mut rng = self.rng.split();
        let (db, journal) = (self.device(index).db.clone(), self.journal.clone());
        let done: Arc<Mutex<Vec<String>>> = Arc::default();
        let held = Arc::clone(&done);
        self.device(index).transport.observe(move |request| {
            if rng.chance(25) {
                let write = journal.write(&db, &mut rng, &format!("w{index}"));
                let route = request.url.rsplit("/v1/").next().unwrap_or_default();
                held.lock().expect("writes").push(format!("{write:?} before {route}"));
            }
        });
        self.note(format!("sync {index} with writes during it"));
        drop(self.sync(index));
        self.device(index).transport.observe(|_| {});
        let done = mem::take(&mut *done.lock().expect("writes"));
        self.log.extend(done.into_iter().map(|write| format!("  {write}")));
    }

    /// Lifts every limit and syncs until nothing moves; returns what still does not.
    pub fn settle(&mut self) -> Vec<String> {
        self.space.server.restart_with(Storage::default());
        self.note("settle");
        for index in 0..DEVICES {
            self.relaunch(index);
        }
        while self.raised < newest_schema() {
            for index in 0..DEVICES {
                drop(self.sync(index));
            }
            self.raised += 1;
            self.set_schemas(self.raised);
            self.note(format!("settle: schemas are raised to {}", self.raised));
        }
        let mut problems = Vec::new();
        for round in 0..SETTLE_ROUNDS {
            problems.clear();
            for index in 0..DEVICES {
                if let Err(error) = self.sync(index) {
                    problems.push(format!("device {index} still fails to sync: {error:?}"));
                }
            }
            if let Some(traced) = self.traced.filter(|_| round < 3) {
                self.trace(traced);
            }
        }
        for index in 0..DEVICES {
            let waiting = waiting(self.device(index));
            if !waiting.is_empty() {
                problems.push(format!("device {index} still has writes to send: {waiting}"));
            }
        }
        problems
    }

    pub fn join_last(&self, problems: &mut Vec<String>) -> Device {
        let device = self.space.server.device();
        let joined = device
            .engine
            .join(SERVER_URL, &self.pairing_code(), "Last", seed_settings())
            .and_then(|_| device.engine.sync_now());
        if let Err(error) = joined {
            problems.push(format!("a device that joins last: {error:?}"));
        }
        device
    }

    fn trace(&mut self, index: usize) {
        let device = self.device(index);
        let mut state: Vec<String> = Vec::new();
        for column in ids(
            &device.db,
            "SELECT name FROM pragma_table_info('sync_state') ORDER BY cid",
        ) {
            let value = device.text(&format!(
                "SELECT COALESCE(CASE typeof({column}) WHEN 'blob' THEN substr(hex({column}), -8)
                    ELSE CAST({column} AS TEXT) END, '0') FROM sync_state"
            ));
            if value != "0" {
                state.push(format!("{column}={value}"));
            }
        }
        let text = format!("    [{index}: {} | waiting: {}]", state.join(" "), waiting(device));
        self.note(text);
    }
}

fn newest_schema() -> u32 {
    RAISED_KINDS
        .map(|kind| kind.spec().schema)
        .into_iter()
        .max()
        .unwrap_or(FIRST_SCHEMA)
}

/// The writes a device has yet to send, or `""`.
fn waiting(device: &Device) -> String {
    device.text(
        "SELECT COALESCE(group_concat(state || ' #' || sender_seq || ' ' || kind || '/' || substr(id, -6) || ' '
                || COALESCE(group_name, 'delete'), ', '), '')
         FROM (SELECT iif(in_flight, 'in flight', 'pending') AS state, sender_seq, kind, id, group_name FROM sync_outbox
               UNION ALL
               SELECT 'held for ' || reason, sender_seq, kind, id, group_name FROM sync_held)",
    )
}

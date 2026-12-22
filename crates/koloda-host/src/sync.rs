//! The sync host both native hosts run: the one `Engine` a database file starts, its background runner, and the wire
//! shapes and `sync.*` error codes their JS reads (`apps/electron/IPC.md` §Sync; the phone's façade crosses the same
//! JSON).
//!
//! The host passes in what differs: the secret store, and the event sink that takes the runner's events to its JS.
//! It runs these calls on a thread of its own; they wait on the network, so they stay out of [`crate::dispatch`].
//!
//! INVARIANT: host calls that wait on the network run on the host's sync worker, never on its database worker.
//! The status only reads, and a nudge only fires a trigger, so they do not queue there.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use koloda::app::db::Database;
use koloda::app::error::{error_codes, AppError};
use koloda::app::init::SeedSettings;
use koloda::app::secrets::SecretStore;
use koloda::domain::algorithms::InsertAlgorithmData;
use koloda::domain::templates::InsertTemplateData;
use koloda::repo::sync::apply::{Hold, HoldReason};
use koloda::repo::sync::join::JoinMode;
use koloda::repo::sync::repair::Starter;
use koloda_sync::devices::DeviceSummary;
use koloda_sync::disk::SystemDisk;
use koloda_sync::engine::Engine;
use koloda_sync::error::SyncError;
use koloda_sync::images::{ImageDownloads, ImagePolicy};
use koloda_sync::pairing::ImportMode;
use koloda_sync::runner::{Budget, Event, EventSink, TokioTimer};
use koloda_sync::status::{State, Status, Stop};
use koloda_sync::transport::HttpTransport;
use koloda_sync_proto::transport::{ErrorCode, Platform};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Codes a host call fails with; `libs/app` `ERROR_MESSAGES` has a message for each (`error-parity.test.ts`).
pub mod sync_error_codes {
    pub const UNREACHABLE: &str = "sync.unreachable";
    pub const UPDATE_REQUIRED: &str = "sync.update-required";
    pub const UNAUTHORIZED: &str = "sync.unauthorized";
    pub const PAIRING_FAILED: &str = "sync.pairing-failed";
    pub const RATE_LIMITED: &str = "sync.rate-limited";
    pub const SERVER: &str = "sync.server";
    pub const ALREADY_ENROLLED: &str = "sync.already-enrolled";
    pub const NOT_ENROLLED: &str = "sync.not-enrolled";
    pub const DETACHED: &str = "sync.detached";
    pub const PAIR_AGAIN: &str = "sync.pair-again";
    pub const RESTORE_HELD: &str = "sync.restore-held";
    pub const CLOCK_SKEW: &str = "sync.clock-skew";
    pub const ATTACHED_ELSEWHERE: &str = "sync.attached-elsewhere";
    pub const CANNOT_JOIN: &str = "sync.cannot-join";
    pub const INSECURE_SERVER_URL: &str = "sync.insecure-server-url";
    pub const LOW_DISK: &str = "sync.low-disk";
    pub const FAILED: &str = "sync.failed";
}

#[derive(Deserialize)]
pub struct StarterWire {
    algorithm: InsertAlgorithmData,
    template: InsertTemplateData,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSpaceWire {
    server_url: String,
    setup_token: String,
    space_name: String,
    device_name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingWire {
    code: String,
    expires_at: i64,
    server_url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceWire {
    id: String,
    name: String,
    platform: &'static str,
    last_seen_at: i64,
    is_revoked: bool,
    forked_from_id: Option<String>,
    paired_by_id: Option<String>,
    is_self: bool,
}

impl From<DeviceSummary> for DeviceWire {
    fn from(device: DeviceSummary) -> DeviceWire {
        DeviceWire {
            id: device.id.to_string(),
            name: device.name,
            platform: device.platform.as_wire(),
            last_seen_at: i64::try_from(device.last_seen).unwrap_or(i64::MAX),
            is_revoked: device.revoked_at.is_some(),
            forked_from_id: device.forked_from.map(|id| id.to_string()),
            paired_by_id: device.paired_by.map(|id| id.to_string()),
            is_self: device.is_self,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRequestWire {
    server_url: String,
    code: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewWire {
    space_name: String,
    counts: BTreeMap<String, u64>,
    bytes: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinWire {
    server_url: String,
    code: String,
    device_name: String,
    settings: SeedSettings,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinedWire {
    mode: &'static str,
    known_ids: usize,
    status: StatusWire,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TickedWire {
    has_run: bool,
    is_done: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImagePolicyWire {
    Always,
    Unmetered,
    WhenShown,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageDownloadsWire {
    policy: ImagePolicyWire,
    media_policy: ImagePolicyWire,
    is_metered: bool,
}

impl From<ImagePolicyWire> for ImagePolicy {
    fn from(wire: ImagePolicyWire) -> ImagePolicy {
        match wire {
            ImagePolicyWire::Always => ImagePolicy::Always,
            ImagePolicyWire::Unmetered => ImagePolicy::Unmetered,
            ImagePolicyWire::WhenShown => ImagePolicy::WhenShown,
        }
    }
}

impl From<ImageDownloadsWire> for ImageDownloads {
    fn from(wire: ImageDownloadsWire) -> ImageDownloads {
        ImageDownloads {
            policy: wire.policy.into(),
            media_policy: wire.media_policy.into(),
            is_metered: wire.is_metered,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImportModeWire {
    Add,
    Replace,
}

pub struct SyncHost {
    db: Database,
    engine: OnceLock<Engine>,
    sink: OnceLock<Arc<dyn EventSink>>,
    is_running: AtomicBool,
    // WHY: the phone may set the policy before sync starts; the engine takes it at start, so its first cycle follows it.
    images: Mutex<ImageDownloads>,
}

impl SyncHost {
    pub fn new(db: Database) -> SyncHost {
        SyncHost {
            db,
            engine: OnceLock::new(),
            sink: OnceLock::new(),
            is_running: AtomicBool::new(false),
            images: Mutex::new(ImageDownloads::default()),
        }
    }

    // WHY: JS starts sync on every load; a reload must not start a second engine or runner.
    // The first call's sink stays, and the secret store of the call that started the engine; later ones are dropped.
    pub fn start(
        &self,
        starter: StarterWire,
        secrets: Arc<dyn SecretStore>,
        sink: Arc<dyn EventSink>,
    ) -> Result<Status, SyncError> {
        let engine = self.start_engine(starter, secrets)?;
        self.sink.get_or_init(|| sink);
        let status = engine.status()?;
        if is_in_space(&status) {
            self.start_runner()?;
        }
        Ok(status)
    }

    // INVARIANT: starts no runner. A background run wakes a process the system may have just started for it, and a
    // runner there would keep syncing until the system kills the process; the app starts one when it opens.
    pub fn tick(
        &self,
        starter: StarterWire,
        secrets: Arc<dyn SecretStore>,
        budget: Budget,
    ) -> Result<TickedWire, SyncError> {
        let engine = self.start_engine(starter, secrets)?;
        if !is_tick_due(&engine.status()?) {
            return Ok(TickedWire {
                has_run: false,
                is_done: true,
            });
        }
        let ticked = engine.tick(budget)?;
        Ok(TickedWire {
            has_run: true,
            is_done: ticked.is_done,
        })
    }

    fn start_engine(&self, starter: StarterWire, secrets: Arc<dyn SecretStore>) -> Result<&Engine, SyncError> {
        Ok(match self.engine.get() {
            Some(engine) => engine,
            None => {
                let engine = Engine::start(
                    self.db.clone(),
                    secrets,
                    Arc::new(HttpTransport::new()?),
                    Arc::new(SystemDisk),
                    platform(),
                    Starter {
                        algorithm: starter.algorithm,
                        template: starter.template,
                    },
                )?;
                // INVARIANT: the policy is handed over and the engine put in place under the policy's lock, so a policy
                // set meanwhile either reaches the engine here or finds it in `set_image_downloads`. The start itself
                // runs outside the lock: the phone sets the policy from its UI thread.
                let images = lock_images(&self.images)?;
                engine.set_image_downloads(*images)?;
                self.engine.get_or_init(|| engine)
            }
        })
    }

    pub fn create_space(&self, data: CreateSpaceWire) -> Result<Status, SyncError> {
        let engine = self.engine()?;
        engine.create_space(&data.server_url, &data.setup_token, &data.space_name, &data.device_name)?;
        self.sync_soon()?;
        engine.status()
    }

    pub fn preview(&self, data: PreviewRequestWire) -> Result<PreviewWire, SyncError> {
        let preview = self.engine()?.preview(&data.server_url, &data.code)?;
        Ok(PreviewWire {
            space_name: preview.name,
            counts: preview.counts,
            bytes: preview.bytes,
        })
    }

    pub fn join(&self, data: JoinWire) -> Result<JoinedWire, SyncError> {
        let engine = self.engine()?;
        let joined = engine.join(&data.server_url, &data.code, &data.device_name, data.settings)?;
        self.sync_soon()?;
        Ok(JoinedWire {
            mode: join_mode_wire(joined.mode),
            known_ids: joined.known_ids,
            status: engine.status()?.into(),
        })
    }

    pub fn import(&self, mode: ImportModeWire) -> Result<Status, SyncError> {
        let engine = self.engine()?;
        engine.import(match mode {
            ImportModeWire::Add => ImportMode::Add,
            ImportModeWire::Replace => ImportMode::Replace,
        })?;
        self.sync_soon()?;
        engine.status()
    }

    pub fn issue_pairing(&self) -> Result<PairingWire, SyncError> {
        let engine = self.engine()?;
        let issued = engine.issue_pairing(None)?;
        Ok(PairingWire {
            code: issued.code,
            // WHY: the server stamps the expiry by its clock; the countdown runs on this one.
            expires_at: i64::try_from(issued.expires_at).unwrap_or(i64::MAX) - engine.skew_ms(),
            server_url: issued.server_url,
        })
    }

    pub fn devices(&self) -> Result<Vec<DeviceWire>, SyncError> {
        let devices = self.engine()?.devices()?;
        Ok(devices.into_iter().map(DeviceWire::from).collect())
    }

    pub fn revoke_device(&self, id: &str) -> Result<(), SyncError> {
        let id = Uuid::parse_str(id)
            .map_err(|error| SyncError::Local(AppError::new(error_codes::UNKNOWN, Some(error.to_string()))))?;
        self.engine()?.revoke_device(id)
    }

    pub fn detach(&self) -> Result<Status, SyncError> {
        let engine = self.engine()?;
        engine.detach()?;
        engine.status()
    }

    pub fn accept_restore(&self) -> Result<Status, SyncError> {
        let engine = self.engine()?;
        engine.accept_restore()?;
        self.sync_soon()?;
        engine.status()
    }

    pub fn engine(&self) -> Result<&Engine, SyncError> {
        self.engine.get().ok_or_else(|| {
            SyncError::Local(AppError::new(
                error_codes::UNKNOWN,
                Some("the sync engine has not started".to_string()),
            ))
        })
    }

    pub fn notify_local_change(&self) {
        // WHY: a write before the engine starts waits in the outbox; the runner's first cycle pushes it.
        if let Some(engine) = self.engine.get() {
            engine.notify_local_change();
        }
    }

    pub fn nudge(&self) {
        if let Some(engine) = self.engine.get() {
            engine.nudge();
        }
    }

    pub fn set_image_downloads(&self, wire: ImageDownloadsWire) -> Result<(), SyncError> {
        let downloads = ImageDownloads::from(wire);
        let mut images = lock_images(&self.images)?;
        *images = downloads;
        match self.engine.get() {
            Some(engine) => engine.set_image_downloads(downloads),
            None => Ok(()),
        }
    }

    // WHY: a card shown before the engine starts asks again when it is shown next; nothing would fetch for it now.
    pub fn request_images(&self, ids: Vec<String>) -> Result<(), SyncError> {
        match self.engine.get() {
            Some(engine) => engine.request_images(ids),
            None => Ok(()),
        }
    }

    // WHY: enrolling, joining, importing, and accepting a restore start no cycle; a runner that already ran would wait
    // for its next poll.
    fn sync_soon(&self) -> Result<(), SyncError> {
        self.start_runner()?;
        self.nudge();
        Ok(())
    }

    // WHY: a file in no space has nothing to sync; the join or the space creation that gives it one starts the runner.
    fn start_runner(&self) -> Result<(), SyncError> {
        let (Some(engine), Some(sink)) = (self.engine.get(), self.sink.get()) else {
            return Ok(());
        };
        if !self.is_running.swap(true, Ordering::SeqCst) {
            engine.start_runner(Arc::clone(sink), Arc::new(TokioTimer))?;
        }
        Ok(())
    }
}

fn join_mode_wire(mode: JoinMode) -> &'static str {
    match mode {
        JoinMode::Blank => "blank",
        JoinMode::UntouchedSeed => "untouchedSeed",
        JoinMode::Used => "used",
        JoinMode::Reattach => "reattach",
        JoinMode::AttachedElsewhere => "attachedElsewhere",
    }
}

fn platform() -> Platform {
    if cfg!(target_os = "windows") {
        Platform::DesktopWin
    } else if cfg!(target_os = "macos") {
        Platform::DesktopMac
    } else if cfg!(target_os = "ios") {
        Platform::Ios
    } else if cfg!(target_os = "android") {
        Platform::Android
    } else {
        Platform::DesktopLinux
    }
}

// INVARIANT: no tick while the space downloads. A bounded tick that spends its budget mid-snapshot starts the
// snapshot over on its next lease (PROTOCOL.md §Bootstrap), so ticking through a large one never ends; the download
// runs while the app is open. A file waiting for the Add or Replace choice syncs nothing either.
fn is_tick_due(status: &Status) -> bool {
    is_in_space(status) && !matches!(status.state, State::Bootstrapping | State::ImportPending)
}

fn is_in_space(status: &Status) -> bool {
    // WHY: a revoked or detached file shows `Revoked`, or `Restored` when a restore detached it.
    !matches!(
        status.state,
        State::NotEnrolled | State::Stopped(Stop::Revoked | Stop::Restored)
    )
}

pub fn to_app_error(error: SyncError) -> AppError {
    match error {
        SyncError::Local(error) => error,
        other => AppError::new(error_code(&other), Some(other.to_string())),
    }
}

fn error_code(error: &SyncError) -> &'static str {
    use sync_error_codes as codes;
    match error {
        SyncError::Local(_) => error_codes::UNKNOWN,
        SyncError::Transport { .. } => codes::UNREACHABLE,
        SyncError::UpdateRequired { .. } => codes::UPDATE_REQUIRED,
        SyncError::Server {
            code: ErrorCode::Unauthorized,
            ..
        } => codes::UNAUTHORIZED,
        SyncError::Server {
            code: ErrorCode::PairingFailed,
            ..
        } => codes::PAIRING_FAILED,
        SyncError::Server {
            code: ErrorCode::RateLimited,
            ..
        } => codes::RATE_LIMITED,
        SyncError::Server { .. } | SyncError::PushRefused { .. } => codes::SERVER,
        SyncError::AlreadyEnrolled => codes::ALREADY_ENROLLED,
        SyncError::NotEnrolled => codes::NOT_ENROLLED,
        SyncError::Revoked | SyncError::Detached => codes::DETACHED,
        SyncError::UnknownDevice | SyncError::PairAgain => codes::PAIR_AGAIN,
        SyncError::RestoreHeld => codes::RESTORE_HELD,
        SyncError::ClockSkew { .. } => codes::CLOCK_SKEW,
        SyncError::CannotJoin(JoinMode::AttachedElsewhere) => codes::ATTACHED_ELSEWHERE,
        SyncError::CannotJoin(_) => codes::CANNOT_JOIN,
        SyncError::InsecureServerUrl(_) => codes::INSECURE_SERVER_URL,
        SyncError::LowDisk { .. } => codes::LOW_DISK,
        SyncError::Behind
        | SyncError::Restored { .. }
        | SyncError::BudgetSpent
        | SyncError::Held(_)
        | SyncError::Metered { .. } => codes::FAILED,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusWire {
    state: StateWire,
    last_success_at: Option<i64>,
    pending: usize,
    held: usize,
    held_for_space: usize,
    held_for_app: usize,
    uploads: usize,
    fetches: usize,
    lag_hot: Option<u64>,
    lag_cold: Option<u64>,
    skew_ms: i64,
    hold: Option<HoldWire>,
    is_over_quota: bool,
    push_resumes_at: Option<i64>,
}

// WHY: no `metered`: no host reports a metered network to the engine, so nothing waits on one.
impl From<Status> for StatusWire {
    fn from(status: Status) -> StatusWire {
        StatusWire {
            state: status.state.into(),
            last_success_at: status.last_success_ms,
            pending: status.pending,
            held: status.held.for_room,
            held_for_space: status.held.for_space,
            held_for_app: status.held.for_app,
            uploads: status.uploads,
            fetches: status.fetches,
            lag_hot: status.lag_hot,
            lag_cold: status.lag_cold,
            skew_ms: status.skew_ms,
            hold: status.hold.map(HoldWire::from),
            is_over_quota: status.is_over_quota,
            push_resumes_at: status.push_resumes_at_ms,
        }
    }
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum StateWire {
    NotEnrolled,
    ImportPending,
    Bootstrapping,
    Idle,
    Syncing,
    Stopped { stop: StopWire },
}

impl From<State> for StateWire {
    fn from(state: State) -> StateWire {
        match state {
            State::NotEnrolled => StateWire::NotEnrolled,
            State::ImportPending => StateWire::ImportPending,
            State::Bootstrapping => StateWire::Bootstrapping,
            State::Idle => StateWire::Idle,
            State::Syncing => StateWire::Syncing,
            State::Stopped(stop) => StateWire::Stopped { stop: stop.into() },
        }
    }
}

#[derive(Serialize)]
#[serde(tag = "reason", rename_all = "camelCase")]
enum StopWire {
    ClockSkew,
    Revoked,
    UnknownDevice,
    AuthoritativeRestore,
    Restored,
    PushRefused { code: ErrorCode },
    LowDisk { needed: u64, free: u64 },
    Unreachable,
    UpdateRequired,
    Error { message: String },
}

impl From<Stop> for StopWire {
    fn from(stop: Stop) -> StopWire {
        match stop {
            Stop::ClockSkew => StopWire::ClockSkew,
            Stop::Revoked => StopWire::Revoked,
            Stop::UnknownDevice => StopWire::UnknownDevice,
            Stop::AuthoritativeRestore => StopWire::AuthoritativeRestore,
            Stop::Restored => StopWire::Restored,
            Stop::PushRefused(code) => StopWire::PushRefused { code },
            Stop::LowDisk { needed, free } => StopWire::LowDisk { needed, free },
            Stop::Unreachable => StopWire::Unreachable,
            Stop::UpdateRequired => StopWire::UpdateRequired,
            Stop::Error(message) => StopWire::Error { message },
        }
    }
}

#[derive(Serialize)]
struct HoldWire {
    lane: &'static str,
    seq: i64,
    reason: HoldReasonWire,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
enum HoldReasonWire {
    CorruptEnvelope,
    UpdateRequired,
}

impl From<Hold> for HoldWire {
    fn from(hold: Hold) -> HoldWire {
        HoldWire {
            lane: hold.lane.as_wire(),
            seq: hold.seq,
            reason: match hold.reason {
                HoldReason::CorruptEnvelope => HoldReasonWire::CorruptEnvelope,
                HoldReason::UpdateRequired => HoldReasonWire::UpdateRequired,
            },
        }
    }
}

/// An engine event as its host's JS reads it.
#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum EventWire {
    Changed { kinds: Vec<&'static str> },
    Status { status: StatusWire },
    Error { message: String },
    AttachmentsFetched { ids: Vec<String> },
}

impl From<Event> for EventWire {
    fn from(event: Event) -> EventWire {
        match event {
            Event::Changed { kinds } => EventWire::Changed {
                kinds: kinds.into_iter().map(|kind| kind.as_wire()).collect(),
            },
            Event::Status(status) => EventWire::Status { status: status.into() },
            Event::Error(message) => EventWire::Error { message },
            Event::AttachmentsFetched { ids } => EventWire::AttachmentsFetched { ids },
        }
    }
}

fn lock_images(images: &Mutex<ImageDownloads>) -> Result<std::sync::MutexGuard<'_, ImageDownloads>, SyncError> {
    images
        .lock()
        .map_err(|error| SyncError::Local(AppError::new(error_codes::UNKNOWN, Some(error.to_string()))))
}

#[cfg(test)]
mod tests {
    use koloda::repo::sync::apply::{Hold, HoldReason};
    use koloda::repo::sync::outbox::HeldCounts;
    use koloda_sync_proto::registry::{Kind, Lane};
    use serde_json::json;

    use super::*;

    fn status(state: State) -> Status {
        Status {
            state,
            last_success_ms: Some(1_760_000_000_000),
            pending: 3,
            held: HeldCounts {
                for_room: 4,
                for_space: 5,
                for_app: 6,
            },
            uploads: 1,
            fetches: 2,
            lag_hot: Some(40),
            lag_cold: None,
            skew_ms: -250,
            hold: Some(Hold {
                lane: Lane::Cold,
                seq: 17,
                reason: HoldReason::CorruptEnvelope,
            }),
            is_over_quota: true,
            metered: None,
            push_resumes_at_ms: Some(1_760_000_060_000),
        }
    }

    #[test]
    fn status_crosses_with_its_state_hold_and_times() {
        let wire = serde_json::to_value(StatusWire::from(status(State::Syncing))).unwrap();

        assert_eq!(
            wire,
            json!({
                "state": { "type": "syncing" },
                "lastSuccessAt": 1_760_000_000_000_i64,
                "pending": 3,
                "held": 4,
                "heldForSpace": 5,
                "heldForApp": 6,
                "uploads": 1,
                "fetches": 2,
                "lagHot": 40,
                "lagCold": null,
                "skewMs": -250,
                "hold": { "lane": "cold", "seq": 17, "reason": "corruptEnvelope" },
                "isOverQuota": true,
                "pushResumesAt": 1_760_000_060_000_i64,
            })
        );
    }

    #[test]
    fn each_stop_crosses_with_its_reason_and_fields() {
        let cases = [
            (Stop::ClockSkew, json!({ "reason": "clockSkew" })),
            (Stop::Revoked, json!({ "reason": "revoked" })),
            (Stop::UnknownDevice, json!({ "reason": "unknownDevice" })),
            (Stop::AuthoritativeRestore, json!({ "reason": "authoritativeRestore" })),
            (Stop::Restored, json!({ "reason": "restored" })),
            (
                Stop::PushRefused(ErrorCode::StampAhead),
                json!({ "reason": "pushRefused", "code": "stamp_ahead" }),
            ),
            (
                Stop::LowDisk { needed: 900, free: 100 },
                json!({ "reason": "lowDisk", "needed": 900, "free": 100 }),
            ),
            (Stop::Unreachable, json!({ "reason": "unreachable" })),
            (Stop::UpdateRequired, json!({ "reason": "updateRequired" })),
            (
                Stop::Error("the sync server answered 500".to_string()),
                json!({ "reason": "error", "message": "the sync server answered 500" }),
            ),
        ];
        for (stop, expected) in cases {
            let wire = serde_json::to_value(StatusWire::from(status(State::Stopped(stop)))).unwrap();
            assert_eq!(wire["state"], json!({ "type": "stopped", "stop": expected }));
        }
    }

    #[test]
    fn events_cross_with_their_type_and_wire_kinds() {
        let changed = Event::Changed {
            kinds: vec![Kind::Cards, Kind::SettingsLearning],
        };
        assert_eq!(
            serde_json::to_value(EventWire::from(changed)).unwrap(),
            json!({ "type": "changed", "kinds": ["cards", "settings.learning"] })
        );
        let fetched = Event::AttachmentsFetched {
            ids: vec!["ab".to_string()],
        };
        assert_eq!(
            serde_json::to_value(EventWire::from(fetched)).unwrap(),
            json!({ "type": "attachmentsFetched", "ids": ["ab"] })
        );
    }

    #[test]
    fn each_policy_crosses_from_its_wire_name() {
        let cases = [
            ("always", ImagePolicy::Always),
            ("unmetered", ImagePolicy::Unmetered),
            ("whenShown", ImagePolicy::WhenShown),
        ];
        for (name, policy) in cases {
            let images: ImageDownloadsWire =
                serde_json::from_value(json!({ "policy": name, "mediaPolicy": "always", "isMetered": true })).unwrap();
            let media: ImageDownloadsWire =
                serde_json::from_value(json!({ "policy": "always", "mediaPolicy": name, "isMetered": false })).unwrap();
            assert_eq!(
                (ImageDownloads::from(images), ImageDownloads::from(media)),
                (
                    ImageDownloads {
                        policy,
                        media_policy: ImagePolicy::Always,
                        is_metered: true
                    },
                    ImageDownloads {
                        policy: ImagePolicy::Always,
                        media_policy: policy,
                        is_metered: false
                    }
                ),
                "{name}"
            );
        }
    }

    #[test]
    fn a_file_in_no_space_does_not_run() {
        let cases = [
            (State::NotEnrolled, false),
            (State::Stopped(Stop::Revoked), false),
            (State::Stopped(Stop::Restored), false),
            (State::Stopped(Stop::UnknownDevice), true),
            (State::ImportPending, true),
            (State::Idle, true),
        ];
        for (state, expected) in cases {
            assert_eq!(is_in_space(&status(state.clone())), expected, "{state:?}");
        }
    }

    #[test]
    fn a_background_tick_runs_only_in_a_space_whose_download_and_choice_are_behind_it() {
        let cases = [
            (State::NotEnrolled, false),
            (State::ImportPending, false),
            (State::Bootstrapping, false),
            (State::Stopped(Stop::Revoked), false),
            (State::Stopped(Stop::Restored), false),
            (State::Idle, true),
            (State::Syncing, true),
            (State::Stopped(Stop::Unreachable), true),
        ];
        for (state, is_due) in cases {
            let label = format!("{state:?}");
            assert_eq!(is_tick_due(&status(state)), is_due, "{label}");
        }
    }

    #[test]
    fn errors_cross_with_a_sync_code_and_local_errors_keep_theirs() {
        let server = |code| SyncError::Server {
            status: 401,
            code,
            message: String::new(),
        };
        let cases = [
            (
                SyncError::Transport {
                    status: None,
                    message: "refused".to_string(),
                },
                "sync.unreachable",
            ),
            (
                SyncError::UpdateRequired {
                    status: 409,
                    message: "unknown variant `brand_new`".to_string(),
                },
                "sync.update-required",
            ),
            (server(ErrorCode::Unauthorized), "sync.unauthorized"),
            (server(ErrorCode::PairingFailed), "sync.pairing-failed"),
            (server(ErrorCode::RateLimited), "sync.rate-limited"),
            (server(ErrorCode::Internal), "sync.server"),
            (SyncError::Revoked, "sync.detached"),
            (SyncError::PairAgain, "sync.pair-again"),
            (
                SyncError::CannotJoin(JoinMode::AttachedElsewhere),
                "sync.attached-elsewhere",
            ),
            (SyncError::CannotJoin(JoinMode::Used), "sync.cannot-join"),
            (
                SyncError::InsecureServerUrl("http://example.test".to_string()),
                "sync.insecure-server-url",
            ),
            (SyncError::BudgetSpent, "sync.failed"),
            (SyncError::Local(AppError::new("keyring", None)), "keyring"),
        ];
        for (error, expected) in cases {
            assert_eq!(to_app_error(error).code, expected);
        }
    }
}

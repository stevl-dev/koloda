//! UniFFI façade over `koloda` for `apps/mobile`, as `apps/electron/src-rust` is over NAPI.
//!
//! Data commands go through one export, `dispatch`, over `koloda-host` (`docs/decisions/HOST-COMMANDS.md`).
//! Payloads cross as JSON strings in the shapes the desktop addon takes and returns;
//! `apps/mobile/src/host` converts them to and from the TS domain types.

use koloda::app::db::Database;
use koloda::app::error::{error_codes, AppError};
use koloda::app::secrets::SecretStore;
use koloda::domain::attachments::{attachment_kind, AttachmentKind};
use koloda::repo;
use koloda_host::optimizer::OptimizerHost;
use koloda_host::sync::{
    ImageDownloadsWire, ImportModeWire, JoinWire, PreviewRequestWire, StarterWire, StatusWire, SyncHost,
};
use koloda_host::worker::{self, Job};
use koloda_sync::error::SyncError;
use koloda_sync::runner::EventSink;
use std::collections::HashMap;
use std::panic::{self, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex, OnceLock};
use sync::{EventQueue, BACKGROUND_BUDGET};
use tokio::sync::oneshot;

mod sync;

uniffi::setup_scaffolding!();

/// `AppError` as JS receives it; `apps/mobile` rebuilds the `@koloda/app` `AppError` from its fields.
#[derive(Debug, uniffi::Error)]
pub enum MobileError {
    App { code: String, details: Option<String> },
}

impl std::fmt::Display for MobileError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let MobileError::App { code, details } = self;
        match details {
            Some(details) => write!(f, "{code}: {details}"),
            None => write!(f, "{code}"),
        }
    }
}

impl std::error::Error for MobileError {}

impl From<AppError> for MobileError {
    fn from(err: AppError) -> Self {
        MobileError::App {
            code: err.code,
            details: err.details,
        }
    }
}

fn unknown(details: String) -> MobileError {
    AppError::new(error_codes::UNKNOWN, Some(details)).into()
}

// WHY: a malformed payload must reach JS inside the `{code, details}` envelope like domain failures do,
// so the app builds a translatable `AppError` instead of an unclassified serde string.
fn from_wire<T: serde::de::DeserializeOwned>(json: &str) -> Result<T, MobileError> {
    serde_json::from_str(json).map_err(|e| unknown(e.to_string()))
}

fn to_wire<T: serde::Serialize>(value: &T) -> Result<String, MobileError> {
    serde_json::to_string(value).map_err(|e| unknown(e.to_string()))
}

fn image_extension(mime: &str) -> &'static str {
    match mime {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/avif" => "avif",
        _ => "img",
    }
}

// INVARIANT: the id is the SHA-256 of the bytes, so a cache file that exists already holds them.
// The check also keeps an id from naming a path outside the cache directory.
/// A file the renderer can load: the stored file of audio or video, or an image copied into the cache.
fn attachment_file(db: &Database, id: &str, cache_dir: &str) -> Result<Option<String>, MobileError> {
    if id.len() != 64 || !id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err(unknown(format!("Not an attachment id: {id}")));
    }
    let Some(attachment) = repo::attachments::get_attachment(db, id)? else {
        return Ok(None);
    };
    if attachment_kind(&attachment.mime) != AttachmentKind::Image {
        let path = repo::attachments::attachment_file_path(db, id)?;
        return Ok(path.map(|path| path.to_string_lossy().into_owned()));
    }
    let path = PathBuf::from(cache_dir).join(format!("{id}.{}", image_extension(&attachment.mime)));
    if !path.exists() {
        let Some(bytes) = repo::attachments::get_attachment_bytes(db, id)? else {
            return Ok(None);
        };
        std::fs::create_dir_all(cache_dir).map_err(|e| unknown(e.to_string()))?;
        // WHY: write then rename, so an interrupted write never leaves a partial file under the final name.
        let partial = path.with_extension("partial");
        std::fs::write(&partial, bytes).map_err(|e| unknown(e.to_string()))?;
        std::fs::rename(&partial, &path).map_err(|e| unknown(e.to_string()))?;
    }
    Ok(Some(path.to_string_lossy().into_owned()))
}

fn spawn_worker<C: Send + 'static>(name: &str, context: C) -> Result<Sender<Job<C>>, MobileError> {
    worker::spawn(name, context).map_err(|e| unknown(e.to_string()))
}

async fn queue<C, T, F>(jobs: &Sender<Job<C>>, worker: &'static str, work: F) -> Result<T, MobileError>
where
    C: 'static,
    T: Send + 'static,
    F: FnOnce(&C) -> Result<T, MobileError> + Send + 'static,
{
    let (reply, result) = oneshot::channel();
    let job: Job<C> = Box::new(move |context| {
        // WHY: a panic would otherwise kill the worker and leave every later call pending.
        let outcome = panic::catch_unwind(AssertUnwindSafe(|| work(context)))
            .unwrap_or_else(|_panic| Err(unknown(format!("{worker} worker panicked"))));
        // WHY: the caller may have dropped its future; then nobody waits for the outcome.
        reply.send(outcome).unwrap_or_else(drop);
    });
    jobs.send(job)
        .map_err(|e| unknown(format!("{worker} worker stopped: {e}")))?;
    result
        .await
        .map_err(|_closed| unknown(format!("{worker} worker dropped the call")))?
}

fn registered_vault() -> Result<Arc<dyn SecretStore>, MobileError> {
    koloda_mobile_vault::registered_vault().ok_or_else(|| {
        AppError::new(
            error_codes::SECRET_STORE,
            Some("Register the secret vault before starting sync".to_string()),
        )
        .into()
    })
}

fn sync_error(err: SyncError) -> MobileError {
    koloda_host::sync::to_app_error(err).into()
}

// INVARIANT: one FIFO database worker — calls run in call order, as on desktop, so a read issued after a write
// sees it. Sync calls that wait on the network queue on a second worker of their own, and optimization runs, which
// train for seconds, on a third.
// Each call returns a Promise to JS, so neither SQLite nor the network blocks the JS thread.
#[derive(uniffi::Object)]
pub struct KolodaMobile {
    jobs: Sender<Job<Database>>,
    sync: Arc<SyncHost>,
    sync_jobs: Sender<Job<Arc<SyncHost>>>,
    events: Arc<EventQueue>,
    optimizer: Arc<OptimizerHost>,
    optimizer_jobs: Sender<Job<Arc<OptimizerHost>>>,
}

impl KolodaMobile {
    async fn run<T, F>(&self, work: F) -> Result<T, MobileError>
    where
        T: Send + 'static,
        F: FnOnce(&Database) -> Result<T, MobileError> + Send + 'static,
    {
        queue(&self.jobs, "Database", work).await
    }

    async fn run_sync<T, F>(&self, work: F) -> Result<T, MobileError>
    where
        T: Send + 'static,
        F: FnOnce(&SyncHost) -> Result<T, MobileError> + Send + 'static,
    {
        queue(&self.sync_jobs, "Sync", move |sync: &Arc<SyncHost>| work(sync)).await
    }
}

// INVARIANT: one `KolodaMobile` per database file for the life of the process.
// WHY: a JS reload opens the file again in the same process; a second instance would run a second engine and
// runner on it, since nothing stops the first.
static OPENED: OnceLock<Mutex<HashMap<String, Arc<KolodaMobile>>>> = OnceLock::new();

#[uniffi::export]
impl KolodaMobile {
    // WHY: open + migrate stays synchronous; it runs once at startup, before any screen reads data.
    #[uniffi::constructor]
    pub fn new(db_path: String) -> Result<Arc<Self>, MobileError> {
        let mut opened = OPENED
            .get_or_init(Mutex::default)
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(mobile) = opened.get(&db_path) {
            return Ok(Arc::clone(mobile));
        }
        let db = Database::init(db_path.clone())?;
        let sync = Arc::new(SyncHost::new(db.clone()));
        let optimizer = Arc::new(OptimizerHost::new(db.clone()));
        let mobile = Arc::new(Self {
            jobs: spawn_worker("koloda-db", db)?,
            sync_jobs: spawn_worker("koloda-sync-host", Arc::clone(&sync))?,
            sync,
            events: Arc::new(EventQueue::default()),
            optimizer_jobs: spawn_worker("koloda-optimizer", Arc::clone(&optimizer))?,
            optimizer,
        });
        opened.insert(db_path, Arc::clone(&mobile));
        Ok(mobile)
    }

    pub async fn sync_start(&self, starter: String) -> Result<String, MobileError> {
        let secrets = registered_vault()?;
        let events: Arc<dyn EventSink> = self.events.clone();
        self.run_sync(move |sync| {
            let starter: StarterWire = from_wire(&starter)?;
            let status = sync.start(starter, secrets, events).map_err(sync_error)?;
            to_wire(&StatusWire::from(status))
        })
        .await
    }

    // INVARIANT: not queued on a worker, since it waits for the engine; every call queued behind it would wait too.
    // WHY: the background task calls this in a process the system may have started for it, so it starts the engine
    // itself; the app may never have opened in that process.
    pub async fn sync_tick(&self, starter: String) -> Result<String, MobileError> {
        let secrets = registered_vault()?;
        self.run_sync(move |sync| {
            let starter: StarterWire = from_wire(&starter)?;
            to_wire(&sync.tick(starter, secrets, BACKGROUND_BUDGET).map_err(sync_error)?)
        })
        .await
    }

    pub async fn sync_events(&self) -> Vec<String> {
        self.events.take().await
    }

    pub async fn sync_status(&self) -> Result<String, MobileError> {
        let sync = Arc::clone(&self.sync);
        self.run(move |_db| {
            to_wire(&StatusWire::from(
                sync.engine().and_then(|e| e.status()).map_err(sync_error)?,
            ))
        })
        .await
    }

    pub async fn sync_preview(&self, data: String) -> Result<String, MobileError> {
        self.run_sync(move |sync| {
            let data: PreviewRequestWire = from_wire(&data)?;
            to_wire(&sync.preview(data).map_err(sync_error)?)
        })
        .await
    }

    pub async fn sync_join(&self, data: String) -> Result<String, MobileError> {
        self.run_sync(move |sync| {
            let data: JoinWire = from_wire(&data)?;
            to_wire(&sync.join(data).map_err(sync_error)?)
        })
        .await
    }

    pub async fn sync_import(&self, mode: String) -> Result<String, MobileError> {
        self.run_sync(move |sync| {
            let mode: ImportModeWire = from_wire(&mode)?;
            to_wire(&StatusWire::from(sync.import(mode).map_err(sync_error)?))
        })
        .await
    }

    pub async fn sync_accept_restore(&self) -> Result<String, MobileError> {
        self.run_sync(|sync| to_wire(&StatusWire::from(sync.accept_restore().map_err(sync_error)?)))
            .await
    }

    pub async fn sync_issue_pairing(&self) -> Result<String, MobileError> {
        self.run_sync(|sync| to_wire(&sync.issue_pairing().map_err(sync_error)?))
            .await
    }

    pub async fn sync_devices(&self) -> Result<String, MobileError> {
        self.run_sync(|sync| to_wire(&sync.devices().map_err(sync_error)?))
            .await
    }

    pub async fn sync_revoke_device(&self, id: String) -> Result<(), MobileError> {
        self.run_sync(move |sync| sync.revoke_device(&id).map_err(sync_error))
            .await
    }

    pub async fn sync_detach(&self) -> Result<String, MobileError> {
        self.run_sync(|sync| to_wire(&StatusWire::from(sync.detach().map_err(sync_error)?)))
            .await
    }

    pub fn sync_nudge(&self) {
        self.sync.nudge();
    }

    // WHY: this call and the next are not queued on the sync worker, so a join or a preview in progress holds back
    // neither a policy change nor a shown card's image.
    pub fn sync_set_image_downloads(&self, data: String) -> Result<(), MobileError> {
        let data: ImageDownloadsWire = from_wire(&data)?;
        self.sync.set_image_downloads(data).map_err(sync_error)
    }

    pub fn sync_request_images(&self, ids: Vec<String>) -> Result<(), MobileError> {
        self.sync.request_images(ids).map_err(sync_error)
    }

    // INVARIANT: JS registers a run before it starts it. An async export runs only once JS polls its future, so a
    // cancel sent right after the start could arrive before the run exists; this call is synchronous.
    pub fn register_algorithm_optimization(&self, request_id: String) {
        self.optimizer.register(&request_id);
    }

    /// Runs a registered optimization and returns its outcome, as JSON in the shape desktop returns.
    pub async fn optimize_algorithm(&self, request_id: String, id: String) -> Result<String, MobileError> {
        let progress = self
            .optimizer
            .registered(&request_id)
            .ok_or_else(|| unknown(format!("optimization {request_id} was not registered")))?;
        queue(
            &self.optimizer_jobs,
            "Optimizer",
            move |optimizer: &Arc<OptimizerHost>| {
                // WHY: no callback; JS reads progress with `algorithm_optimization_progress`.
                let outcome = optimizer.run(&request_id, &id, &progress, |_, _| {})?;
                to_wire(&outcome)
            },
        )
        .await
    }

    /// `{ current, total }` of a running optimization; `None` once it ended, or before training sizes its work.
    // WHY: synchronous and not queued, so it never waits behind the run it reads.
    pub fn algorithm_optimization_progress(&self, request_id: String) -> Option<String> {
        let (current, total) = self.optimizer.progress(&request_id)?;
        Some(serde_json::json!({ "current": current, "total": total }).to_string())
    }

    // WHY: synchronous and not queued, so it never waits behind the run it cancels.
    pub fn cancel_algorithm_optimization(&self, request_id: String) {
        self.optimizer.cancel(&request_id);
    }

    // WORKAROUND: Hermes has no `crypto.getRandomValues`, which the `uuid` package the TS domain libs mint ids with
    // needs, so the phone mints the ids a form adds (a template's fields) here.
    pub fn new_id(&self) -> String {
        uuid::Uuid::now_v7().to_string()
    }

    // INVARIANT: every data command runs here, on the database worker, so calls keep their order.
    // WHY: the engine syncs a product write only once it hears of it; the command's flag says which ones are.
    // Unlike desktop's renderer, the phone's JS may call `main-only` commands: it reads AI secrets per request
    // (`docs/decisions/MOBILE-HOST.md`).
    pub async fn dispatch(&self, name: String, args: String) -> Result<String, MobileError> {
        let sync = Arc::clone(&self.sync);
        self.run(move |db| {
            let args: serde_json::Value = from_wire(&args)?;
            let result = koloda_host::dispatch(db, &name, args)?;
            if koloda_host::command(&name).is_some_and(|command| command.notifies_sync) {
                sync.notify_local_change();
            }
            to_wire(&result)
        })
        .await
    }

    pub async fn attachment_file(&self, id: String, cache_dir: String) -> Result<Option<String>, MobileError> {
        self.run(move |db| attachment_file(db, &id, &cache_dir)).await
    }
}

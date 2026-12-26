use koloda::app::db::Database;
use koloda::app::error::{error_codes, AppError};
use koloda::app::secrets::get_secret_store;
use koloda_host::optimizer::OptimizerHost;
use koloda_host::sync::{
    CreateSpaceWire, ImportModeWire, JoinWire, PreviewRequestWire, StarterWire, StatusWire, SyncHost,
};
use koloda_host::worker::{self, Job};
use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ErrorStrategy, ThreadSafeCallContext, ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi::{Env, JsFunction, JsObject};
use napi_derive::napi;
use std::panic::{self, AssertUnwindSafe};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use sync::{EventCallback, JsSink};

#[cfg(debug_assertions)]
mod e2e_secrets;
mod sync;

type ProgressCallback = ThreadsafeFunction<serde_json::Value, ErrorStrategy::Fatal>;

// WHY: these copy a whole card file, which would hold every window's data commands on the database worker meanwhile.
// INVARIANT: off that worker, a read is ordered after an add only by its caller, which awaits the add before it
// saves the card that names the attachment; staging takes no lock, and the insert takes the database's own.
const MEDIA_COMMANDS: [&str; 2] = ["add_attachment", "add_attachment_file"];

fn to_napi_error(err: AppError) -> Error {
    let error_json = serde_json::json!({
        "code": err.code,
        "details": err.details
    });
    Error::from_reason(error_json.to_string())
}

// WHY: serde wire-shape rejections (missing fields, mistyped values) must
// cross NAPI inside the `{code, details}` envelope like domain failures do,
// so the renderer `parseElectronError` builds a translatable `AppError`
// instead of an unclassified raw serde string. `unknown` is enough — the
// TS-side error table already covers it via the parity test.
fn from_wire<T: serde::de::DeserializeOwned>(value: serde_json::Value) -> Result<T> {
    serde_json::from_value(value).map_err(|e| to_napi_error(AppError::new(error_codes::UNKNOWN, Some(e.to_string()))))
}

fn sync_error(err: koloda_sync::error::SyncError) -> Error {
    to_napi_error(koloda_host::sync::to_app_error(err))
}

fn to_value<T: serde::Serialize>(val: &T) -> Result<serde_json::Value> {
    serde_json::to_value(val).map_err(|e| Error::from_reason(e.to_string()))
}

fn extract_id(params: serde_json::Value) -> Result<String> {
    #[derive(serde::Deserialize)]
    struct P {
        id: String,
    }
    from_wire::<P>(params).map(|p| p.id)
}

fn spawn_worker<C: Send + 'static>(name: &str, context: C) -> Result<Sender<Job<C>>> {
    worker::spawn(name, context).map_err(|e| to_napi_error(AppError::new(error_codes::UNKNOWN, Some(e.to_string()))))
}

fn queue<C, T, F>(env: Env, jobs: &Sender<Job<C>>, worker: &'static str, work: F) -> Result<JsObject>
where
    C: 'static,
    T: ToNapiValue + Send + 'static,
    F: FnOnce(&C) -> Result<T> + Send + 'static,
{
    let (deferred, promise) = env.create_deferred()?;
    let job: Job<C> = Box::new(move |context| {
        // WHY: a panic would otherwise kill the worker and leave every later call pending.
        match panic::catch_unwind(AssertUnwindSafe(|| work(context))) {
            Ok(Ok(value)) => deferred.resolve(move |_| Ok(value)),
            Ok(Err(err)) => deferred.reject(err),
            Err(_) => deferred.reject(to_napi_error(AppError::new(
                error_codes::UNKNOWN,
                Some(format!("{worker} worker panicked")),
            ))),
        }
    });
    jobs.send(job).map_err(|e| {
        to_napi_error(AppError::new(
            error_codes::UNKNOWN,
            Some(format!("{worker} worker stopped: {e}")),
        ))
    })?;
    Ok(promise)
}

// WHY: SQLite work used to run on Electron's main thread, so a slow query froze every
// window. Each method now queues its body on a dedicated thread and returns a Promise.
// INVARIANT: one FIFO database worker — its jobs run in call order, exactly as the synchronous calls did,
// so a read issued after a write always sees it. Do not move this onto the libuv pool.
// Sync host calls wait on the network, so they queue on a second FIFO worker of their own; the sync status, which
// only reads, queues on the first, and a nudge does not queue.
// FSRS optimization runs for seconds, so it queues on a third.
// Adding a card file copies up to 500 MiB, so those adds queue on a fourth (`MEDIA_COMMANDS`).
#[napi]
pub struct KolodaDb {
    jobs: Sender<Job<Database>>,
    media_jobs: Sender<Job<Database>>,
    sync: Arc<SyncHost>,
    sync_jobs: Sender<Job<Arc<SyncHost>>>,
    optimizer: Arc<OptimizerHost>,
    optimizer_jobs: Sender<Job<Arc<OptimizerHost>>>,
}

impl KolodaDb {
    fn run<T, F>(&self, env: Env, work: F) -> Result<JsObject>
    where
        T: ToNapiValue + Send + 'static,
        F: FnOnce(&Database) -> Result<T> + Send + 'static,
    {
        queue(env, &self.jobs, "Database", work)
    }

    fn run_sync<T, F>(&self, env: Env, work: F) -> Result<JsObject>
    where
        T: ToNapiValue + Send + 'static,
        F: FnOnce(&SyncHost) -> Result<T> + Send + 'static,
    {
        queue(env, &self.sync_jobs, "Sync", move |sync: &Arc<SyncHost>| work(sync))
    }
}

#[napi]
impl KolodaDb {
    // WHY: open + migrate stays synchronous; it runs once at startup before any window exists.
    #[napi(constructor)]
    pub fn new(db_path: String) -> Result<Self> {
        // INVARIANT: before any worker exists, so the AI repo and the sync engine both get the e2e store.
        #[cfg(debug_assertions)]
        e2e_secrets::install_from_env().map_err(to_napi_error)?;
        let db = Database::init(db_path).map_err(to_napi_error)?;
        let sync = Arc::new(SyncHost::new(db.clone()));
        let optimizer = Arc::new(OptimizerHost::new(db.clone()));
        Ok(Self {
            media_jobs: spawn_worker("koloda-media", db.clone())?,
            jobs: spawn_worker("koloda-db", db)?,
            sync_jobs: spawn_worker("koloda-sync-host", Arc::clone(&sync))?,
            sync,
            optimizer_jobs: spawn_worker("koloda-optimizer", Arc::clone(&optimizer))?,
            optimizer,
        })
    }

    // WHY: one method for every data command (`koloda-host`, docs/decisions/HOST-COMMANDS.md). It runs on the database
    // worker, or the media worker for `MEDIA_COMMANDS`, and tells the sync engine of a product write once it has run.
    #[napi]
    pub fn call(&self, env: Env, name: String, args: Option<serde_json::Value>) -> Result<JsObject> {
        let sync = Arc::clone(&self.sync);
        let (jobs, worker) = if MEDIA_COMMANDS.contains(&name.as_str()) {
            (&self.media_jobs, "Media")
        } else {
            (&self.jobs, "Database")
        };
        queue(env, jobs, worker, move |db: &Database| {
            let result =
                koloda_host::dispatch(db, &name, args.unwrap_or(serde_json::Value::Null)).map_err(to_napi_error)?;
            if koloda_host::command(&name).is_some_and(|command| command.notifies_sync) {
                sync.notify_local_change();
            }
            Ok(result)
        })
    }

    #[napi]
    pub fn optimize_algorithm(&self, env: Env, params: serde_json::Value, on_progress: JsFunction) -> Result<JsObject> {
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct P {
            request_id: String,
            id: String,
        }
        let P { request_id, id } = from_wire(params)?;
        let on_progress: ProgressCallback = on_progress
            .create_threadsafe_function(0, |ctx: ThreadSafeCallContext<serde_json::Value>| Ok(vec![ctx.value]))?;
        let progress = self.optimizer.register(&request_id);
        queue(
            env,
            &self.optimizer_jobs,
            "Optimizer",
            move |optimizer: &Arc<OptimizerHost>| {
                let report = |current: usize, total: usize| {
                    on_progress.call(
                        serde_json::json!({ "requestId": request_id, "current": current, "total": total }),
                        ThreadsafeFunctionCallMode::NonBlocking,
                    );
                };
                let outcome = optimizer
                    .run(&request_id, &id, &progress, report)
                    .map_err(to_napi_error)?;
                to_value(&outcome)
            },
        )
    }

    // WHY: synchronous on purpose — it only flags the run, and must not wait behind the run it cancels.
    #[napi]
    pub fn cancel_algorithm_optimization(&self, params: serde_json::Value) -> Result<()> {
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct P {
            request_id: String,
        }
        let P { request_id } = from_wire(params)?;
        self.optimizer.cancel(&request_id);
        Ok(())
    }

    #[napi]
    pub fn sync_start(&self, env: Env, starter: serde_json::Value, on_event: JsFunction) -> Result<JsObject> {
        let on_event: EventCallback = on_event
            .create_threadsafe_function(0, |ctx: ThreadSafeCallContext<serde_json::Value>| Ok(vec![ctx.value]))?;
        self.run_sync(env, move |sync| {
            let starter: StarterWire = from_wire(starter)?;
            let secrets = get_secret_store().map_err(to_napi_error)?;
            let status = sync
                .start(starter, secrets, Arc::new(JsSink(on_event)))
                .map_err(sync_error)?;
            to_value(&StatusWire::from(status))
        })
    }

    #[napi]
    pub fn sync_create_space(&self, env: Env, data: serde_json::Value) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let data: CreateSpaceWire = from_wire(data)?;
            let status = sync.create_space(data).map_err(sync_error)?;
            to_value(&StatusWire::from(status))
        })
    }

    #[napi]
    pub fn sync_issue_pairing(&self, env: Env) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let pairing = sync.issue_pairing().map_err(sync_error)?;
            to_value(&pairing)
        })
    }

    #[napi]
    pub fn sync_devices(&self, env: Env) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let devices = sync.devices().map_err(sync_error)?;
            to_value(&devices)
        })
    }

    #[napi]
    pub fn sync_revoke_device(&self, env: Env, params: serde_json::Value) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let id = extract_id(params)?;
            sync.revoke_device(&id).map_err(sync_error)
        })
    }

    #[napi]
    pub fn sync_detach(&self, env: Env) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let status = sync.detach().map_err(sync_error)?;
            to_value(&StatusWire::from(status))
        })
    }

    #[napi]
    pub fn sync_preview(&self, env: Env, data: serde_json::Value) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let data: PreviewRequestWire = from_wire(data)?;
            let preview = sync.preview(data).map_err(sync_error)?;
            to_value(&preview)
        })
    }

    #[napi]
    pub fn sync_join(&self, env: Env, data: serde_json::Value) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let data: JoinWire = from_wire(data)?;
            let joined = sync.join(data).map_err(sync_error)?;
            to_value(&joined)
        })
    }

    #[napi]
    pub fn sync_import(&self, env: Env, params: serde_json::Value) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            #[derive(serde::Deserialize)]
            struct P {
                mode: ImportModeWire,
            }
            let p: P = from_wire(params)?;
            let status = sync.import(p.mode).map_err(sync_error)?;
            to_value(&StatusWire::from(status))
        })
    }

    #[napi]
    pub fn sync_accept_restore(&self, env: Env) -> Result<JsObject> {
        self.run_sync(env, move |sync| {
            let status = sync.accept_restore().map_err(sync_error)?;
            to_value(&StatusWire::from(status))
        })
    }

    // WHY: it only reads the database, so it queues there and never waits behind a sync call on the network.
    #[napi]
    pub fn sync_status(&self, env: Env) -> Result<JsObject> {
        let sync = Arc::clone(&self.sync);
        self.run(env, move |_| {
            let status = sync.engine().and_then(|engine| engine.status()).map_err(sync_error)?;
            to_value(&StatusWire::from(status))
        })
    }

    // WHY: synchronous on purpose — it only fires a trigger, and must not wait behind a sync call on the network.
    #[napi]
    pub fn sync_nudge(&self) {
        self.sync.nudge();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wire_shape_rejection_carries_code_envelope() {
        // Serde failures must reach the renderer as `{code, details}`
        // so `parseElectronError` builds a classified `AppError`, not a raw string.
        let Err(error) = from_wire::<CreateSpaceWire>(serde_json::json!({ "id": 123 })) else {
            panic!("a payload missing its fields must be rejected");
        };
        let payload: serde_json::Value = serde_json::from_str(&error.reason).expect("envelope must be JSON");
        assert_eq!(payload["code"], "unknown");
        assert!(payload["details"].as_str().unwrap().contains("missing field"));
    }

    // WHY: `call` matches these by name, so one renamed in `koloda-host` would quietly run on the database worker.
    #[test]
    fn media_commands_exist() {
        for name in MEDIA_COMMANDS {
            assert!(koloda_host::command(name).is_some(), "{name} is no host command");
        }
    }
}

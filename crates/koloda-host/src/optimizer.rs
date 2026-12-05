//! FSRS weight optimization for both native hosts (`docs/decisions/FSRS-OPTIMIZER.md`).
//!
//! Runs queue on a thread of their own: training takes seconds and must not hold up the database or sync threads.
//! Desktop reports progress to a callback from [`OptimizerHost::run`]; the phone's JS, which takes no callbacks from
//! Rust, reads it with [`OptimizerHost::progress`].

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use koloda::app::db::Database;
use koloda::app::error::{error_codes, AppError};
use koloda::domain::optimizer::{
    is_aborted, new_progress, optimize, progress_counts, request_abort, OptimizationOutcome, OptimizationProgress,
};
use koloda::repo;
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);

pub struct OptimizerHost {
    db: Database,
    runs: Mutex<HashMap<String, OptimizationProgress>>,
}

impl OptimizerHost {
    pub fn new(db: Database) -> OptimizerHost {
        OptimizerHost {
            db,
            runs: Mutex::new(HashMap::new()),
        }
    }

    // INVARIANT: called before the run is queued, so a cancel sent after the start call finds the run,
    // even while an earlier run still holds the thread.
    pub fn register(&self, request_id: &str) -> OptimizationProgress {
        let progress = new_progress();
        self.lock_runs().insert(request_id.to_string(), progress.clone());
        progress
    }

    /// The progress of a run registered and not yet ended.
    pub fn registered(&self, request_id: &str) -> Option<OptimizationProgress> {
        self.lock_runs().get(request_id).cloned()
    }

    pub fn cancel(&self, request_id: &str) {
        if let Some(progress) = self.lock_runs().get(request_id) {
            request_abort(progress);
        }
    }

    // WHY: reads through its own handle to the one connection, as the sync host does. A write still queued on the
    // database thread may land after this read: the run then misses that write's reviews, and applying refuses
    // weights whose parameters changed.
    // WHY: progress goes to a plain `(current, total)` callback, so tests run the host without a JS environment;
    // desktop wraps its napi function in it, and the phone passes one that does nothing.
    pub fn run(
        &self,
        request_id: &str,
        algorithm_id: &str,
        progress: &OptimizationProgress,
        on_progress: impl Fn(usize, usize),
    ) -> Result<OptimizationOutcome, AppError> {
        // INVARIANT: a run cancelled while queued resolves `Cancelled` without reading its reviews, so even a run
        // whose algorithm is gone by then resolves as cancelled (apps/electron/IPC.md).
        if is_aborted(progress) {
            self.lock_runs().remove(request_id);
            return Ok(OptimizationOutcome::Cancelled);
        }
        let outcome = repo::optimizer::get_optimization_input(&self.db, algorithm_id).and_then(|input| {
            thread::scope(|scope| {
                let training = scope.spawn(|| optimize(&input, progress));
                let mut reporter = ProgressReporter::default();
                while !training.is_finished() {
                    thread::sleep(PROGRESS_INTERVAL);
                    reporter.poll(progress_counts(progress), &on_progress);
                }
                training.join().unwrap_or_else(|_| {
                    Err(AppError::new(
                        error_codes::ALGORITHMS_OPTIMIZER_FAILED,
                        Some("training panicked".to_string()),
                    ))
                })
            })
        });
        self.lock_runs().remove(request_id);
        outcome
    }

    /// A registered run's training steps done and planned; `None` once it ended, or while its total is unknown.
    pub fn progress(&self, request_id: &str) -> Option<(usize, usize)> {
        let (current, total) = progress_counts(self.lock_runs().get(request_id)?);
        (total > 0).then_some((current, total))
    }

    fn lock_runs(&self) -> MutexGuard<'_, HashMap<String, OptimizationProgress>> {
        self.runs.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

// WHY: split from the poll loop so tests can feed it counts; a small history trains in less than one poll interval.
#[derive(Default)]
struct ProgressReporter {
    reported: Option<usize>,
}

impl ProgressReporter {
    fn poll(&mut self, (current, total): (usize, usize), on_progress: &impl Fn(usize, usize)) {
        if total > 0 && self.reported != Some(current) {
            self.reported = Some(current);
            on_progress(current, total);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use koloda::domain::algorithms::InsertAlgorithmData;
    use serde_json::json;

    use super::*;

    fn host_with_algorithm() -> (OptimizerHost, String) {
        let db = Database::in_memory().expect("in-memory database opens");
        let data: InsertAlgorithmData = serde_json::from_value(json!({
            "title": "Preset",
            "content": {
                "type": "fsrs",
                "retention": 90,
                "weights": "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, \
                            0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869, \
                            0.1567, 0.0801, 0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, 0.5333, 0.3048",
                "isFuzzEnabled": true,
                "learningSteps": [[1, "m"]],
                "relearningSteps": [[10, "m"]],
                "maximumInterval": 36500,
            },
        }))
        .expect("valid algorithm");
        let algorithm = repo::algorithms::add_algorithm(&db, data).expect("algorithm adds");
        (OptimizerHost::new(db), algorithm.id)
    }

    #[test]
    fn a_run_cancelled_while_queued_resolves_cancelled() {
        let (host, algorithm_id) = host_with_algorithm();
        let first = host.register("first");
        let queued = host.register("queued");

        // The cancel arrives after both runs are registered and before either starts, as for a run still queued.
        host.cancel("queued");
        let outcome = host
            .run("queued", &algorithm_id, &queued, |_, _| {})
            .expect("a cancelled run is not an error");
        let first_outcome = host
            .run("first", &algorithm_id, &first, |_, _| {})
            .expect("the first run ends");

        assert_eq!(outcome, OptimizationOutcome::Cancelled);
        assert!(
            matches!(first_outcome, OptimizationOutcome::NotEnoughData { .. }),
            "the other run is not cancelled: {first_outcome:?}"
        );
    }

    #[test]
    fn a_run_cancelled_while_queued_resolves_cancelled_even_when_its_algorithm_is_gone() {
        let (host, _) = host_with_algorithm();
        let progress = host.register("queued");

        host.cancel("queued");
        let outcome = host
            .run("queued", "deleted-algorithm", &progress, |_, _| {})
            .expect("a cancelled run is not an error");

        assert_eq!(outcome, OptimizationOutcome::Cancelled);
        assert!(host.lock_runs().is_empty(), "the cancelled run leaves no entry");
    }

    #[test]
    fn progress_is_reported_only_once_known_and_only_when_it_moves() {
        let reports = RefCell::new(Vec::new());
        let on_progress = |current, total| reports.borrow_mut().push((current, total));
        let mut reporter = ProgressReporter::default();

        // Before training sizes its work, the total is zero.
        reporter.poll((0, 0), &on_progress);
        reporter.poll((0, 10), &on_progress);
        reporter.poll((0, 10), &on_progress);
        reporter.poll((4, 10), &on_progress);
        reporter.poll((4, 10), &on_progress);
        reporter.poll((10, 10), &on_progress);

        assert_eq!(*reports.borrow(), vec![(0, 10), (4, 10), (10, 10)]);
    }

    #[test]
    fn progress_is_none_before_training_sizes_its_work_and_after_the_run_ends() {
        let (host, algorithm_id) = host_with_algorithm();
        let progress = host.register("polled");

        // Before training sizes its work, the total is zero.
        let before = host.progress("polled");
        host.run("polled", &algorithm_id, &progress, |_, _| {})
            .expect("the run ends");

        assert_eq!(before, None);
        assert_eq!(host.progress("polled"), None, "an ended run has no progress");
        assert_eq!(host.progress("unknown"), None);
    }

    #[test]
    fn a_finished_run_is_forgotten() {
        let (host, algorithm_id) = host_with_algorithm();
        let progress = host.register("done");

        host.run("done", &algorithm_id, &progress, |_, _| {})
            .expect("the run ends");

        assert!(host.lock_runs().is_empty(), "a finished run leaves no entry");
        host.cancel("done");
        host.cancel("unknown");
        assert!(host.lock_runs().is_empty());
    }
}

//! Random histories of three devices in one space: product writes, syncs, lost replies, crashes, old file copies,
//! re-attaches, server restores, quotas, collections, and a schema raise. Then every limit is lifted, everything
//! syncs, and every file must hold what two devices that join last hold.
//!
//! `README.md` says how to run them and what they cannot see. A bug that a history finds gets a test of its own in
//! the lowest suite that sees it (`agents/TESTING.md` §Sync crates).

mod compare;
mod journal;
mod world;
mod writes;

use std::any::Any;
use std::collections::BTreeMap;
use std::panic::catch_unwind;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, PoisonError};
use std::thread;

use world::{World, DEVICES};

const STEPS: usize = 60;
/// WHY: measured on 16 cores, more threads take longer: they wait on a lock of the whole process. A long run splits its
/// seeds over several processes instead.
const MAX_WORKERS: usize = 4;
/// Past this many failed seeds, the report only names the seed.
const FULL_REPORTS: usize = 5;
const MAX_PROBLEMS: usize = 10;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Faults {
    Every,
    /// WHY: a device that goes back to an old copy of its file rightly loses its unsent writes, so the journal cannot
    /// tell a lost write from one of those.
    NoOldCopies,
}

struct History {
    log: Vec<String>,
    problems: Vec<String>,
}

fn run(seed: u64, faults: Faults, traced: Option<usize>) -> History {
    let mut world = World::new(seed, faults, traced);
    for _ in 0..STEPS {
        world.step();
    }
    let mut problems = world.settle();
    let first = world.join_last(&mut problems);
    let second = world.join_last(&mut problems);
    problems.extend(compare::differences(
        "the second device to join last",
        &first.db,
        &second.db,
    ));
    for index in 0..DEVICES {
        problems.extend(compare::differences(
            &format!("device {index}"),
            &first.db,
            &world.device(index).db,
        ));
    }
    if faults == Faults::NoOldCopies {
        problems.extend(world.journal.lost_writes(&first.db));
    }
    History {
        log: world.log,
        problems,
    }
}

fn panic_text(panic: &(dyn Any + Send)) -> String {
    panic
        .downcast_ref::<String>()
        .cloned()
        .or_else(|| panic.downcast_ref::<&str>().map(ToString::to_string))
        .unwrap_or_default()
}

fn setting(name: &str) -> Option<u64> {
    let value = std::env::var(name).ok()?;
    Some(value.parse().expect("the HISTORIES_ settings are numbers"))
}

fn run_all(test: &str, faults: Faults) {
    let first = setting("HISTORIES_SEED").unwrap_or(1);
    let count = setting("HISTORIES_COUNT").unwrap_or(40);
    let traced = setting("HISTORIES_TRACE").map(|index| usize::try_from(index).expect("a device index"));
    assert!(
        traced.is_none_or(|index| index < DEVICES),
        "HISTORIES_TRACE names a device below {DEVICES}"
    );
    let next = AtomicU64::new(first);
    let failed: Mutex<BTreeMap<u64, History>> = Mutex::default();
    let workers = thread::available_parallelism().map_or(1, usize::from).min(MAX_WORKERS);
    thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| loop {
                let seed = next.fetch_add(1, Ordering::Relaxed);
                if seed >= first + count {
                    break;
                }
                let history = catch_unwind(|| run(seed, faults, traced)).unwrap_or_else(|panic| History {
                    log: Vec::new(),
                    problems: vec![format!("panicked: {}", panic_text(panic.as_ref()))],
                });
                if !history.problems.is_empty() {
                    failed
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .insert(seed, history);
                }
            });
        }
    });

    let failed = failed.into_inner().unwrap_or_else(PoisonError::into_inner);
    for (at, (seed, history)) in failed.iter().enumerate() {
        println!("{test}, seed {seed}: {} problems", history.problems.len());
        if at < FULL_REPORTS {
            for problem in history.problems.iter().take(MAX_PROBLEMS) {
                println!("  {problem}");
            }
            println!("  history:");
            for line in &history.log {
                println!("    {line}");
            }
        }
        println!(
            "replay: HISTORIES_SEED={seed} HISTORIES_COUNT=1 cargo test -p koloda-sync --test engine histories::{test} -- --ignored"
        );
    }
    let seeds: Vec<&u64> = failed.keys().collect();
    assert!(
        failed.is_empty(),
        "{} of {count} histories failed, seeds {seeds:?}",
        failed.len()
    );
}

#[test]
#[ignore = "random histories, run every night"]
fn every_fault() {
    run_all("every_fault", Faults::Every);
}

#[test]
#[ignore = "random histories, run every night"]
fn latest_write_wins() {
    run_all("latest_write_wins", Faults::NoOldCopies);
}

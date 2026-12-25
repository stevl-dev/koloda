//! A review card's due time recomputed from its memory, for a reschedule after optimized weights are applied or
//! desired retention or the maximum interval changes — Rust-only, with no TS twin.
//!
//! It must give what ts-fsrs would: the FSRS-7 interval, its fuzz, and the maximum interval, as
//! `createFSRSScheduler` in `@koloda/srs` configures them (docs/decisions/FSRS-OPTIMIZER.md).

use fsrs::{MemoryState, FSRS};

use crate::app::error::AppError;
use crate::domain::algorithms_fsrs::AlgorithmFSRS;
use crate::domain::optimizer::clipped_model;

const DAY_MS: f64 = 86_400_000.0;
// INVARIANT: a grade leaves a card in review only for a day or more (`graduatingInterval` in `createFSRSScheduler`).
const MIN_REVIEW_DAYS: f64 = 1.0;

/// What a reschedule reads from a review card.
#[derive(Debug, Clone, PartialEq)]
pub struct RescheduleCard<'a> {
    pub id: &'a str,
    pub reps: i32,
    pub stability: f64,
    pub stability_fast: f64,
    pub difficulty: f64,
    pub last_reviewed_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CardSchedule {
    pub scheduled_days: f64,
    pub due_at: i64,
}

pub struct Rescheduler {
    model: FSRS,
    desired_retention: f32,
    maximum_interval: f64,
    is_fuzz_enabled: bool,
}

impl Rescheduler {
    pub fn new(algorithm: &AlgorithmFSRS) -> Result<Self, AppError> {
        Ok(Self {
            model: clipped_model(&algorithm.weights)?,
            desired_retention: (algorithm.retention / 100.0) as f32,
            maximum_interval: algorithm.maximum_interval as f64,
            is_fuzz_enabled: algorithm.is_fuzz_enabled,
        })
    }

    /// INVARIANT: counted from the last review, so a due time already past stays past and the card is due at once.
    pub fn schedule(&self, card: &RescheduleCard, now: i64) -> CardSchedule {
        let memory = MemoryState {
            stability: card.stability as f32,
            difficulty: card.difficulty as f32,
            stability_fast: card.stability_fast as f32,
        };
        let interval = f64::from(self.model.next_interval_for_state(memory, self.desired_retention));
        let elapsed_days = (now - card.last_reviewed_at).max(0) as f64 / DAY_MS;
        let fuzzed = if self.is_fuzz_enabled && interval >= 2.5 {
            let (min, max) = fuzz_range(interval, elapsed_days, self.maximum_interval);
            // WHY: ts-fsrs seeds fuzz with the card id and its reps after the grade, which the card stores, so an
            // unchanged memory draws from the same seed its last grade drew from.
            (fuzz_factor(&format!("{}{}", card.id, card.reps)) * (max - min + 1.0) + min).floor()
        } else {
            interval
        };
        let scheduled_days = fuzzed.max(MIN_REVIEW_DAYS).min(self.maximum_interval);
        CardSchedule {
            scheduled_days,
            // WHY: ts-fsrs builds the due `Date` from fractional milliseconds, which truncates them.
            due_at: card.last_reviewed_at + (scheduled_days * DAY_MS).trunc() as i64,
        }
    }
}

/// ts-fsrs `FUZZ_RANGES`: `(start, end, factor)` in days.
const FUZZ_RANGES: [(f64, f64, f64); 3] = [(2.5, 7.0, 0.15), (7.0, 20.0, 0.1), (20.0, f64::INFINITY, 0.05)];

/// ts-fsrs `getFuzzRange`, which fuzzes around the capped interval with the uncapped interval's spread.
fn fuzz_range(interval: f64, elapsed_days: f64, maximum_interval: f64) -> (f64, f64) {
    let delta = 1.0
        + FUZZ_RANGES
            .iter()
            .map(|(start, end, factor)| factor * (interval.min(*end) - start).max(0.0))
            .sum::<f64>();
    let capped = interval.min(maximum_interval);
    let max = js_round(capped + delta).min(maximum_interval);
    let mut min = js_round(capped - delta).max(2.0);
    if capped > elapsed_days {
        min = min.max(elapsed_days + 1.0);
    }
    (min.min(max), max)
}

/// The first draw of ts-fsrs `fnv1aMulberry32Rng(seed)`: FNV-1a over UTF-16 code units, then one mulberry32 step.
fn fuzz_factor(seed: &str) -> f64 {
    let mut hash: u32 = 2_166_136_261;
    for unit in seed.encode_utf16() {
        hash ^= u32::from(unit);
        hash = hash.wrapping_mul(16_777_619);
    }
    let mut t = hash.wrapping_add(0x6D2B_79F5);
    t = (t ^ (t >> 15)).wrapping_mul(t | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    f64::from(t ^ (t >> 14)) / 4_294_967_296.0
}

/// JavaScript `Math.round`: halves round up, toward positive infinity.
fn js_round(value: f64) -> f64 {
    (value + 0.5).floor()
}

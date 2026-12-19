//! Reader for the FSRS scheduler pins Vitest also reads.
//! File shape: `crates/koloda/tests/cases/README.md` (§FSRS scheduler pins).

use std::collections::BTreeMap;

use koloda::domain::algorithms_fsrs::AlgorithmFSRS;
use serde::Deserialize;

use crate::common::fsrs_algorithm_content;

/// Weight values by index, written over the file's weights.
pub type WeightChanges = BTreeMap<String, f64>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FsrsSchedulerCases {
    pub algorithm: SharedAlgorithm,
    pub memory: Vec<MemoryCase>,
    pub reschedule: Vec<RescheduleCase>,
    pub clipping: Vec<ClippingCase>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SharedAlgorithm {
    pub retention: f64,
    pub is_fuzz_enabled: bool,
    pub maximum_interval: i64,
    pub weights: Vec<f64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MemoryCase {
    pub name: String,
    #[serde(default)]
    pub weight_changes: WeightChanges,
    /// `(ms after the first grade, rating)`; the first is from New.
    pub grades: Vec<(i64, i32)>,
    /// Stability, fast stability, and difficulty.
    pub stored: [f64; 3],
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RescheduleCase {
    pub name: String,
    /// Stability, fast stability, and difficulty.
    pub memory: [f64; 3],
    #[serde(default)]
    pub algorithm_changes: AlgorithmChanges,
    #[serde(default)]
    pub weight_changes: WeightChanges,
    pub card: SeedCard,
    pub days: f64,
    pub scheduled_days: f64,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AlgorithmChanges {
    pub retention: Option<f64>,
    pub is_fuzz_enabled: Option<bool>,
    pub maximum_interval: Option<i64>,
}

/// The card id and reps that seed the fuzz.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SeedCard {
    pub id: String,
    pub reps: i32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClippingCase {
    pub name: String,
    pub weight_changes: WeightChanges,
    pub clipped: WeightChanges,
}

pub fn fsrs_scheduler_cases() -> FsrsSchedulerCases {
    let path = format!("{}/tests/cases/fsrs-scheduler.json", env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(&path).expect("fsrs-scheduler.json should be readable");
    serde_json::from_str(&text).expect("fsrs-scheduler.json should match its shape")
}

impl FsrsSchedulerCases {
    /// The file's weights with each of `changes` written over them in turn, as the stored comma-separated text.
    pub fn weights(&self, changes: &[&WeightChanges]) -> String {
        let mut weights = self.algorithm.weights.clone();
        for (index, value) in changes.iter().flat_map(|change| change.iter()) {
            let index = index.parse::<usize>().expect("a weight index");
            *weights.get_mut(index).expect("a weight index within the weights") = *value;
        }
        weights.iter().map(f64::to_string).collect::<Vec<_>>().join(", ")
    }

    /// The file's algorithm with `changes` and `weights` written over it.
    pub fn algorithm(&self, changes: &AlgorithmChanges, weights: String) -> AlgorithmFSRS {
        AlgorithmFSRS {
            retention: changes.retention.unwrap_or(self.algorithm.retention),
            is_fuzz_enabled: changes.is_fuzz_enabled.unwrap_or(self.algorithm.is_fuzz_enabled),
            maximum_interval: changes.maximum_interval.unwrap_or(self.algorithm.maximum_interval),
            weights,
            ..fsrs_algorithm_content()
        }
    }
}

//! FSRS algorithm content JSON — mirrors `@koloda/srs` `algorithmFSRSValidation` / `ts-fsrs` parameters.

use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::common::trim_js_whitespace;

pub const LEARNING_STEP_UNITS: &[&str] = &["s", "m", "h", "d"];
pub const FSRS7_WEIGHT_COUNT: usize = 34;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AlgorithmFSRS {
    #[serde(rename = "type")]
    // WHY: Rust keeps a `String` and validates it on write; the union is the TS type's, held in step by
    // `libs/native-host/src/lib/generated-types.test.ts`.
    #[cfg_attr(feature = "ts", ts(type = "\"fsrs\""))]
    pub algorithm_type: String,
    pub retention: f64,
    pub weights: String,
    pub is_fuzz_enabled: bool,
    pub learning_steps: Vec<(i64, String)>,
    pub relearning_steps: Vec<(i64, String)>,
    pub maximum_interval: i64,
}

impl AlgorithmFSRS {
    pub fn validate(&self) -> Result<(), AppError> {
        if self.algorithm_type != "fsrs" {
            return Err(AppError::new(
                error_codes::UNKNOWN,
                Some(format!("Unknown algorithm type: {}", self.algorithm_type)),
            ));
        }

        if self.retention < 70.0 || self.retention > 99.0 || self.retention.fract() != 0.0 {
            return Err(AppError::new(error_codes::VALIDATION_ALGORITHM_FSRS_RETENTION, None));
        }

        for (amount, unit) in &self.learning_steps {
            if *amount <= 0 {
                return Err(AppError::new(
                    error_codes::VALIDATION_ALGORITHM_FSRS_LEARNING_STEPS_AMOUNT,
                    None,
                ));
            }
            if !LEARNING_STEP_UNITS.contains(&unit.as_str()) {
                return Err(AppError::new(
                    error_codes::VALIDATION_ALGORITHM_FSRS_LEARNING_STEPS_UNIT,
                    None,
                ));
            }
        }

        for (amount, unit) in &self.relearning_steps {
            if *amount <= 0 {
                return Err(AppError::new(
                    error_codes::VALIDATION_ALGORITHM_FSRS_RELEARNING_STEPS_AMOUNT,
                    None,
                ));
            }
            if !LEARNING_STEP_UNITS.contains(&unit.as_str()) {
                return Err(AppError::new(
                    error_codes::VALIDATION_ALGORITHM_FSRS_RELEARNING_STEPS_UNIT,
                    None,
                ));
            }
        }

        if self.maximum_interval <= 0 {
            return Err(AppError::new(
                error_codes::VALIDATION_ALGORITHM_FSRS_MAXIMUM_INTERVAL,
                None,
            ));
        }

        let weight_parts: Vec<&str> = self.weights.split(',').collect();
        if weight_parts.len() != FSRS7_WEIGHT_COUNT {
            return Err(AppError::new(error_codes::VALIDATION_ALGORITHM_FSRS_WEIGHTS, None));
        }

        for part in weight_parts.iter() {
            if !trim_js_whitespace(part)
                .parse::<f64>()
                .is_ok_and(|value| value.is_finite())
            {
                return Err(AppError::new(error_codes::VALIDATION_ALGORITHM_FSRS_WEIGHTS, None));
            }
        }

        Ok(())
    }
}

use koloda::domain::algorithms_fsrs::AlgorithmFSRS;
use koloda::domain::reschedule::{RescheduleCard, Rescheduler};

const DAY_MS: i64 = 86_400_000;
const LAST_REVIEW_MS: i64 = 1_767_261_600_000; // 2026-01-01T10:00:00Z

const DEFAULT_WEIGHTS: &str = "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, 0.7024, \
     0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869, 0.1567, 0.0801, \
     0.2421, 0.9464, 0.1433, 0.7145, 0, 0.5667, 0.3734, 0.5333, 0.3048";

/// The default weights with weight 26, which shapes the forgetting curve, at 100, past its FSRS-7 bound.
const CLIPPED_CURVE_WEIGHTS: &str = "0.1104, 2.2395, 3.9221, 11.7841, 6.1686, 0.6457, 3.6807, 1.9795, 0, 1.3826, \
     0.7024, 0.5999, 0.8146, 0.6398, 1, 1.3207, 0.6707, 3.8668, 0.4416, 0.0934, 1.8631, 0.6162, 1.0869, 0.1567, \
     0.0801, 0.2421, 100, 0.1433, 0.7145, 0, 0.5667, 0.3734, 0.5333, 0.3048";

/// Stability, fast stability, and difficulty.
const LAPSED: [f64; 3] = [7.4692048, 74.54883607, 8.65874806];
const MATURE: [f64; 3] = [120.0, 300.0, 4.0];
const FRESH: [f64; 3] = [0.5, 0.6, 7.0];

fn algorithm(change: impl FnOnce(&mut AlgorithmFSRS)) -> AlgorithmFSRS {
    let mut algorithm = AlgorithmFSRS {
        algorithm_type: "fsrs".to_string(),
        retention: 90.0,
        weights: DEFAULT_WEIGHTS.to_string(),
        is_fuzz_enabled: true,
        learning_steps: vec![(1, "m".to_string()), (10, "m".to_string())],
        relearning_steps: vec![(10, "m".to_string())],
        maximum_interval: 36_500,
    };
    change(&mut algorithm);
    algorithm
}

fn card(id: &str, reps: i32, [stability, stability_fast, difficulty]: [f64; 3]) -> RescheduleCard<'_> {
    RescheduleCard {
        id,
        reps,
        stability,
        stability_fast,
        difficulty,
        last_reviewed_at: LAST_REVIEW_MS,
    }
}

fn days_after_last_review(days: f64) -> i64 {
    LAST_REVIEW_MS + (days * DAY_MS as f64) as i64
}

/// A case name, its algorithm, its card, days since the last review, and the scheduled days ts-fsrs gives.
type RescheduleCase = (&'static str, AlgorithmFSRS, RescheduleCard<'static>, f64, f64);

#[test]
fn rescheduled_days_match_what_ts_fsrs_gives() {
    // WHY: rescheduling writes these due times into cards, so they must equal what ts-fsrs gives for the same memory
    // (docs/decisions/FSRS-OPTIMIZER.md).
    // TS twin: "rescheduling from memory" (libs/srs/src/lib/algorithms-fsrs.test.ts).
    let cases: Vec<RescheduleCase> = vec![
        (
            "fuzz off keeps the fractional interval",
            algorithm(|a| a.is_fuzz_enabled = false),
            card("card", 5, LAPSED),
            1.0,
            2.86618648,
        ),
        (
            "fuzz draws a whole day",
            algorithm(|_| {}),
            card("card", 5, LAPSED),
            1.0,
            3.0,
        ),
        (
            "fuzz leaves an interval under 2.5 days",
            algorithm(|_| {}),
            card("card", 5, FRESH),
            0.5,
            0.00113292,
        ),
        (
            "the maximum interval caps it",
            algorithm(|a| {
                a.maximum_interval = 30;
                a.is_fuzz_enabled = false;
            }),
            card("card", 5, MATURE),
            2.0,
            30.0,
        ),
        (
            "fuzz spreads below the cap",
            algorithm(|a| a.maximum_interval = 30),
            card("card", 5, MATURE),
            2.0,
            22.0,
        ),
        (
            "a higher retention brings it in",
            algorithm(|a| a.retention = 97.0),
            card("card", 5, LAPSED),
            60.0,
            0.08948806,
        ),
        (
            "a lower retention pushes it out",
            algorithm(|a| a.retention = 80.0),
            card("card", 5, MATURE),
            10.0,
            2080.0,
        ),
        ("fuzz", algorithm(|_| {}), card("card", 5, MATURE), 5.0, 362.0),
        (
            "the days since the last review raise the fuzz floor",
            algorithm(|_| {}),
            card("card", 5, MATURE),
            350.0,
            367.0,
        ),
        (
            "the seed is the card id and its reps",
            algorithm(|_| {}),
            card("other", 2, MATURE),
            5.0,
            343.0,
        ),
        (
            "clipped weights",
            algorithm(|a| a.weights = CLIPPED_CURVE_WEIGHTS.to_string()),
            card("card", 5, MATURE),
            5.0,
            2639.0,
        ),
    ];

    for (case, algorithm, card, elapsed_days, expected) in cases {
        let schedule = Rescheduler::new(&algorithm)
            .expect("weights should parse")
            .schedule(&card, days_after_last_review(elapsed_days));
        // WHY: the crate computes the interval in f32; ts-fsrs in f64. Fuzzed days are whole and must match exactly.
        let tolerance = if expected.fract() == 0.0 { 1e-9 } else { expected * 1e-5 };
        assert!(
            (schedule.scheduled_days - expected).abs() < tolerance,
            "{case}: {} vs {expected}",
            schedule.scheduled_days
        );
    }
}

#[test]
fn rescheduled_due_time_counts_from_the_last_review_even_when_already_past() {
    let rescheduler = Rescheduler::new(&algorithm(|a| a.retention = 97.0)).expect("weights should parse");
    let now = days_after_last_review(60.0);

    let schedule = rescheduler.schedule(&card("card", 5, LAPSED), now);

    assert_eq!(
        schedule.due_at,
        LAST_REVIEW_MS + (schedule.scheduled_days * DAY_MS as f64) as i64
    );
    assert!(
        schedule.due_at < now,
        "a due time already past is kept, so the card is due at once"
    );
}

use koloda::domain::algorithms_fsrs::AlgorithmFSRS;
use koloda::domain::reschedule::{RescheduleCard, Rescheduler};

use crate::common::fsrs_algorithm_content;
use crate::common::fsrs_scheduler_cases::fsrs_scheduler_cases;

const DAY_MS: i64 = 86_400_000;
const LAST_REVIEW_MS: i64 = 1_767_261_600_000; // 2026-01-01T10:00:00Z

#[test]
fn rescheduled_days_match_what_ts_fsrs_gives() {
    // WHY: rescheduling writes these due times into cards, so they must equal what ts-fsrs gives for the same memory
    // (docs/decisions/FSRS-OPTIMIZER.md).
    // TS twin: "rescheduling from memory" (libs/srs/src/lib/algorithms-fsrs.test.ts), on the same file.
    let cases = fsrs_scheduler_cases();
    for case in &cases.reschedule {
        let algorithm = cases.algorithm(&case.algorithm_changes, cases.weights(&[&case.weight_changes]));
        let [stability, stability_fast, difficulty] = case.memory;
        let card = RescheduleCard {
            id: &case.card.id,
            reps: case.card.reps,
            stability,
            stability_fast,
            difficulty,
            last_reviewed_at: LAST_REVIEW_MS,
        };
        let schedule = Rescheduler::new(&algorithm)
            .expect("weights should parse")
            .schedule(&card, LAST_REVIEW_MS + (case.days * DAY_MS as f64) as i64);
        // WHY: the crate computes the interval in f32; ts-fsrs in f64. Fuzzed days are whole and must match exactly.
        let expected = case.scheduled_days;
        let tolerance = if expected.fract() == 0.0 { 1e-9 } else { expected * 1e-5 };
        assert!(
            (schedule.scheduled_days - expected).abs() < tolerance,
            "{}: {} vs {expected}",
            case.name,
            schedule.scheduled_days
        );
    }
}

#[test]
fn rescheduled_due_time_counts_from_the_last_review_even_when_already_past() {
    let algorithm = AlgorithmFSRS {
        retention: 97.0,
        ..fsrs_algorithm_content()
    };
    let rescheduler = Rescheduler::new(&algorithm).expect("weights should parse");
    let now = LAST_REVIEW_MS + 60 * DAY_MS;
    let card = RescheduleCard {
        id: "card",
        reps: 5,
        stability: 7.5,
        stability_fast: 75.0,
        difficulty: 8.7,
        last_reviewed_at: LAST_REVIEW_MS,
    };

    let schedule = rescheduler.schedule(&card, now);

    assert_eq!(
        schedule.due_at,
        LAST_REVIEW_MS + (schedule.scheduled_days * DAY_MS as f64) as i64
    );
    assert!(
        schedule.due_at < now,
        "a due time already past is kept, so the card is due at once"
    );
}

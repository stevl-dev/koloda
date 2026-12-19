use koloda::domain::cards::CardState;
use koloda::domain::optimizer::{replay_card_memories, CardMemory, ReviewRecord};

use crate::common::fsrs_scheduler_cases::fsrs_scheduler_cases;

const DAY_MS: i64 = 86_400_000;
const START_MS: i64 = 1_767_261_600_000; // 2026-01-01T10:00:00Z

/// One card's grades as `(ms after START_MS, rating)`; the first is from New.
fn history(card_id: &str, grades: &[(i64, i32)]) -> Vec<ReviewRecord> {
    grades
        .iter()
        .enumerate()
        .map(|(index, &(offset, rating))| ReviewRecord {
            id: format!("{card_id}-{index}"),
            card_id: card_id.to_string(),
            rating,
            state: if index == 0 {
                CardState::New.as_i32()
            } else {
                CardState::Review.as_i32()
            },
            reviewed_at: START_MS + offset,
        })
        .collect()
}

fn assert_close(actual: CardMemory, expected: [f64; 3], case: &str) {
    let actual = [actual.stability, actual.stability_fast, actual.difficulty];
    for (actual, expected) in actual.into_iter().zip(expected) {
        // WHY: the crate computes in f32; ts-fsrs in f64.
        assert!(
            ((actual - expected) / expected).abs() < 1e-5,
            "{case}: {actual} vs {expected}"
        );
    }
}

#[test]
fn replayed_memory_matches_what_the_scheduler_stores() {
    // WHY: applying optimized weights writes this replay into cards, so it must equal what grading the same history
    // with ts-fsrs stores (docs/decisions/FSRS-OPTIMIZER.md).
    // TS twin: "stores the memory the optimizer's replay recomputes" (libs/srs/src/lib/algorithms-fsrs.test.ts), on the
    // same file.
    let cases = fsrs_scheduler_cases();
    for case in &cases.memory {
        let weights = cases.weights(&[&case.weight_changes]);
        let memories = replay_card_memories(&weights, &history("card", &case.grades)).expect("replay should run");
        assert_close(memories["card"], case.stored, &case.name);
    }
}

#[test]
fn replay_leaves_out_a_card_whose_history_does_not_start_at_new() {
    let mut partial = history("partial", &[(0, 3), (3 * DAY_MS, 3)]);
    partial.remove(0);
    let reviews = [history("complete", &[(0, 3)]), partial].concat();

    let memories = replay_card_memories(&fsrs_scheduler_cases().weights(&[]), &reviews).expect("replay should run");

    assert_eq!(memories.keys().collect::<Vec<_>>(), ["complete"]);
}

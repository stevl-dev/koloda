# FSRS workload estimate

A preset's desired retention is a slider with no hint of its cost (`docs/specs/ALGORITHMS.md`).
Workload grows fast near the top: raising retention from 90% to 95% roughly doubles the reviews.
Anki shows the expected workload next to the slider.

## Shape

- Next to desired retention, the relative workload at the chosen value, such as "about twice the reviews of 90%",
  or a small curve over the range.
- Recomputed as the slider moves, from the preset's weights.
- No data change: pure computation.

## Library

The `fsrs` crate already in use for the optimizer ships `expected_workload` and
`expected_workload_with_existing_cards`, and accepts FSRS-7's 34 weights.
Read the installed version's source before relying on its defaults, such as the grade probabilities and costs
in `SimulatorConfig`.

## Open questions

- Default grade rates and answer times, or the user's own from their reviews.
- Only new cards, or the preset's existing cards too.
- How the figure reads: relative to a reference retention, minutes per day, or both.
- The web demo has no Rust, so it shows nothing there, or a TypeScript port.
- `docs/decisions/FSRS-OPTIMIZER.md` keeps scheduling in TypeScript.
  The estimate schedules only hypothetical cards, so the decision should say whether that is allowed.

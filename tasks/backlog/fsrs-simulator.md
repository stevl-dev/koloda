# FSRS simulator

Nothing shows what a preset will cost over time.
Anki's simulator runs a preset forward without touching any card, and charts each simulated day.

## Shape

- Inputs: days to simulate, new cards per day, maximum reviews per day, desired retention.
- Output per day: review count, time spent, and how many cards would be known.
- Starting from the preset's real cards, or from an empty deck.
- Opened from the preset editor; compares two settings side by side, such as 85% and 90%.
- No data change: pure computation.

## Library

The `fsrs` crate already in use ships `simulate`, `simulate_summary`, and `optimal_retention`,
and accepts FSRS-7's 34 weights.
Read the installed version's source before relying on `SimulatorConfig` defaults.

## Open questions

- The crate schedules simulated cards its own way.
  Learning steps, fuzz, and Koloda's soft daily limits differ, so the result is an estimate; how the page says so.
- Grade rates and answer times from the user's own reviews, as Anki does, or defaults.
- `docs/decisions/FSRS-OPTIMIZER.md` keeps scheduling in TypeScript.
  A simulator schedules only hypothetical cards; the decision should name it as allowed.
- Run time for a large deck over a year, on the phone, and whether it can be cancelled.
- Whether to offer an optimal retention from `optimal_retention`, or leave that to the workload estimate.
- Shares its host command and charts with `fsrs-workload-estimate`, so the two may land together.

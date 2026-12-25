# Rule cases

Boundary cases for the validation rules that Zod and `koloda` both enforce.
`cargo test` and Vitest read the same files, so the two sides cannot drift apart.
The ruling is `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` (§Rule cases).
Two files hold no rule tables: `editor-sync-groups.json` (§Editor sync groups) and `fsrs-scheduler.json`
(§FSRS scheduler pins).

## Shape

A rule file is a list of rule tables.
A table is `{ "rule": "<name>", "cases": [...] }`; a test asks for its table by name.
A case is `{ "name", "input", "expect" }`.

- `input` is whatever the rule's test builds its payload from.
  A case with no `input` key tests an omitted field.
- `{ "repeat": "<text>", "times": <n> }` anywhere in `input` stands for that text repeated `n` times.
  An optional `"separator"` goes between the copies.
- In `attachments.json`, bytes are written as hex (whitespace ignored) or a list of hex parts.
  `{ "hex": "<prefix>", "length": <n>, "fill": "<byte>" }` is the prefix filled out to `n` bytes, for size caps.
  Caps are literals, not the constants, so changing a cap on one host fails a case instead of moving the boundary.
- `expect` is one of:
  - `{ "accepted": true }`, optionally with `"stored"` for the normalized value (`null` for absent);
  - `{ "accepted": false }`, for a payload serde refuses before `validate()` runs, so no code exists to share;
    the TS side matches it with any Zod issue;
  - `{ "code": "<error code>" }`;
  - `{ "allowed": true | false }`, for a rule that allows or refuses a change rather than validating a value.
- A case the sides answer differently on purpose has `"expect": { "ts": ..., "rust": ... }`.
  It also has a `"divergence"` string naming the entry in the decision's Accepted divergences list.

## Readers

- Rust: `crates/koloda/tests/common/cases.rs`.
- TS: `libs/srs/src/test/rule-cases.ts`, and copies in `libs/app/src/test/rule-cases.ts` and
  `libs/ai/src/test/rule-cases.ts`.

`libs/srs`, `libs/app`, and `libs/ai` list this directory in their `test` Nx inputs,
so a change here reruns their suites.

## Editor sync groups

`editor-sync-groups.json` ties each editor's refresh list to the sync field-group registry
(`crates/koloda-sync-proto/src/registry.rs`).
An open editor refreshes the fields its list names when a sync changes them.

- The file is a list of `{ "kind", "groups" }` entries, one per kind that has an editor.
- `kind` is the kind's wire name.
- `groups` maps every field group of the kind, by wire name, to the editor's form path.
  A group that no editor shows maps to `null`.

Readers:

- Rust: `crates/koloda/tests/domain/editor_sync_groups_tests.rs` checks that each kind's groups are the registry's.
- TS: `libs/srs-react/src/lib/components/editor-sync-groups.test.ts` and
  `libs/settings-react/src/lib/settings-learning.test.tsx` check that each editor's list holds the kind's paths.

`libs/srs-react` and `libs/settings-react` list this directory in their `test` Nx inputs too.

## FSRS scheduler pins

`fsrs-scheduler.json` holds the numbers the crate's FSRS-7 code must give to match ts-fsrs
(`docs/decisions/FSRS-OPTIMIZER.md`).
Only the TS side runs ts-fsrs, so after a ts-fsrs bump the numbers change here, once, and the crate must follow.

- `algorithm` is the base: `retention`, `isFuzzEnabled`, `maximumInterval`, and the 34 `weights`.
- A case's `weightChanges` maps a weight's index to a value written over the base weights.
- `memory` cases grade a new card: `grades` lists `[ms after the first grade, rating]`, and `stored` is the stability,
  fast stability, and difficulty ts-fsrs stores.
- `reschedule` cases schedule from a `memory` (stability, fast stability, difficulty), with `algorithmChanges` over the
  base, the fuzz seed's `card` id and reps, and `days` since the last review; `scheduledDays` is what ts-fsrs gives,
  raised to one day when it is less.
- `clipping` cases give `weightChanges` past the FSRS-7 bounds and the `clipped` values ts-fsrs uses instead.

Readers:

- Rust: `crates/koloda/tests/common/fsrs_scheduler_cases.rs`, used by `reschedule_tests.rs`,
  `optimizer_replay_tests.rs`, and `optimizer_tests.rs` in `crates/koloda/tests/domain/`.
- TS: `libs/srs/src/test/fsrs-scheduler-cases.ts`, used by `libs/srs/src/lib/algorithms-fsrs.test.ts`.

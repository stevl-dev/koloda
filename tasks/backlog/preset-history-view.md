# Preset history view

Every algorithm keeps a history of its parameters, and the app does not display it
(`docs/specs/ALGORITHMS.md` §History).
A revision holds the full parameter set, when it was recorded, and who made it: the user or the optimizer.
Revisions survive deleting their algorithm.
No data change: the revisions table exists, and it syncs.
Nothing reads revisions yet; both repos only write them
(`crates/koloda/src/repo/algorithms.rs`, `libs/db-sqlite/src/lib/algorithms.ts`).

## Shape

- A read of one algorithm's revisions, newest first, on both repos, and a host command for the native hosts.
- A history list in the preset editor: each revision's time and author.
- Opening a revision shows its parameters, with the ones that changed from the previous revision marked.

## Open questions

- Restore an old revision as the current parameters, or view only.
  Restoring is a save, so it records a new revision.
  Whether restoring old weights recomputes memory states, as applying optimized weights does.
- Whether the history shows on the phone's preset editor too.
- Whether the assistant reads history, for example to explain why retention changed after an optimization.
- How long the list gets: the optimizer can add a revision on every apply.

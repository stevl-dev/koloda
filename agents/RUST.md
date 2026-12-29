# koloda Routing Guide

Unexpected routes in `crates/koloda`. Layout and boundaries are in `crates/koloda/README.md`,
sync internals in `src/repo/sync/README.md` and `crates/koloda-sync-proto/PROTOCOL.md`.

## Per-task notes

- **Entity CRUD**: register new test modules in `tests/domain/main.rs` / `tests/integration/main.rs`,
  with no new `tests/*.rs` crate root.
  Add the command in `crates/koloda-host` (`agents/ADD-HOST-COMMAND.md`).
- **Error codes**: `error_codes` in `src/app/error.rs`, returned from domain validation, not from lookup misses.
  Mirror the string and its message in `libs/app/src/lib/error.ts`.
- **Settings slices**: `SettingsName` and `normalize()` in `src/domain/settings.rs`,
  mirrored in `allowedSettings` of `libs/settings`.
- **FSRS state predicates**: build them from `src/repo/fsrs_sql.rs`, not from inline state integers.
- **Review totals**: `calculate_todays_review_totals` mirrors `calculateTodaysReviewTotals` in `libs/srs`.
- **Product writes**: open `Capture::begin` in the write's transaction, or sync never sends the change
  (`crates/koloda/src/repo/sync/README.md` (§Sync capture)). No test catches a new write that skips it.
- **Review writes**: `insert_review` is the single write path, for remote apply too.

## Non-negotiables

- `domain/` must not import `rusqlite`.
  SQL lives in `repo/` (plus the DB status probe in `app/init.rs`).
- `domain/` must not import `repo/`.
  `tests/domain/domain_imports_tests.rs` fails when a domain line names `rusqlite` or `repo` outside a comment.
- Domain importing `crate::app::error` is intentional.
  Shared `AppError` codes stay aligned with `@koloda/app`.
- Each domain file mirrors one TS module, entity per file (`docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`).
  Change both sides together.

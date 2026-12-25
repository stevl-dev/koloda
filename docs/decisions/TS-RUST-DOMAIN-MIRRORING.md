# TypeScript ↔ Rust domain mirroring

## Ruling

Keep a Rust desktop backend (`koloda`) and a TypeScript web/domain layer.
Mirror domain shapes across both.
Do not treat the duplication as accidental debt to collapse by removing one side.

### Persistence owners

Both hosts run SQLite on one migration series, `crates/koloda/src/migrations/V*.sql`.
The schema workflow is `agents/DB.md`.

| Platform | Owner |
| --- | --- |
| Web (`apps/web`) | `@koloda/db-sqlite`, in-process TypeScript over `wa-sqlite` |
| Desktop (Electron) | `koloda` over rusqlite, exposed to Electron through NAPI |
| Mobile (`apps/mobile`) | `koloda` over rusqlite, exposed to the app through UniFFI |

Do not run desktop DB I/O from TypeScript, or web DB I/O through Rust (for example a WASM `koloda`).
Changing either owner needs a new decision.
Product tables and columns stay structurally equivalent on both hosts.

### Split source of truth

| Concern | Source of truth | Mirror / consumer |
| --- | --- | --- |
| AI provider identity and secrets redaction | Rust (`koloda` domain + repo) | `@koloda/ai` catalog and secrets schemas |
| FSRS scheduling | TypeScript (`@koloda/srs`, lesson flow in `@koloda/srs-react`) | Backends persist client-computed card/review results. The native backends reschedule only on an explicit reschedule request, and applying optimized weights, saving changed weights, or pointing a deck at another algorithm recomputes card memory in Rust (`docs/decisions/FSRS-OPTIMIZER.md`) |
| FSRS weight fitting | Rust (`koloda`, on desktop and the phone; `docs/decisions/FSRS-OPTIMIZER.md`) | No TS twin; the renderer shows results and applies weights |
| Shared product entities (cards, decks, templates, settings, …) | Both sides must agree | Update Zod (`libs/srs`, `libs/app`) and Rust domain together |

When a field or invariant changes, update every owning layer in the same change.
Prefer deleting and reshaping call sites over compatibility shims (`agents/BACKWARDS-COMPATIBILITY.md`).

Schema and domain edits are multi-package by default (TS libs + `koloda`, including web SQLite repos).
Do not remove Rust validation, move FSRS scheduling into Rust, or invent adapter layers
unless that is an explicit new decision.
Fitting FSRS weights is that decision: `docs/decisions/FSRS-OPTIMIZER.md`.

### Rule cases

- A rule that both sides enforce has its boundary cases in one JSON file under `crates/koloda/tests/cases/`.
- Each case is an input and the expected result.
  The result shapes are in `crates/koloda/tests/cases/README.md`.
- Vitest and `cargo test` both read the file.
  Neither side keeps its own copy of a shared row.
- A case the sides answer differently on purpose carries both answers and names the accepted divergence.
- Repository behavior both hosts implement has its cases in `crates/koloda/tests/repo-cases/`, once its operation
  has an adapter on both hosts.
  A case seeds rows through each host's repos, runs one operation, and states what it returns or the error code.
  The shape is in `crates/koloda/tests/repo-cases/README.md`.
  `cargo test` runs them over `koloda`, and Vitest over `@koloda/db-sqlite`.
- An editor's list of fields to refresh after a sync is tied to the Rust field-group registry
  through `crates/koloda/tests/cases/editor-sync-groups.json`.
  `cargo test` checks the file against the registry, and Vitest checks each editor's list against the file.
- A test that only one side needs stays in that side's test file.

### Accepted divergences

These numeric/serde edges are deliberately not mirrored; do not re-flag them as drift.

- Rust `i32` upper bounds are not mirrored in Zod (e.g. `reviews.time` rejects negatives on both sides,
  but only serde rejects values past 2^31−1).
  Values that large are nonsense for the fields involved.
- FSRS learning-step amounts are `i64` in Rust vs the safe-integer bound (2^53) in Zod
  (`learningStepValidation` in `libs/srs/src/lib/algorithms-fsrs.ts`).
  Step durations can never approach either limit.
- Rust repos write sync bookkeeping (`sync_*` tables) in the same transaction as each product write.
  Web repos do not, because the web host does not sync (`docs/decisions/APP-ROLES.md`).
  The `sync_*` tables still exist on both hosts through the shared migration series.
  What the bookkeeping covers is in `crates/koloda/README.md`.
- Rust `Option<T>` accepts an explicit JSON `null` where the TS twin uses `.optional()`
  (which rejects `null`, accepting only absence).
  Renderer payloads never carry explicit nulls (`toWire` drops `undefined`),
  so the leniency is reachable only by hand-crafted input, where failing open on desktop is harmless.
- Web repos parse every stored entity row with the write-time Zod schema; desktop repos deserialize it without
  `validate()`.
  A stored row outside today's rules still lists on desktop, and fails the read with the operation's code on web.
- Desktop `get_settings` reports a stored row that fails `validate()` with that validation code; web reports `db.get`.
  The repo-level delete guards read the learning row with `db.get` on both hosts.
- Desktop `set_settings`, `patch_settings`, and `set_settings_values` keep the stored AI profiles and write only the
  rest of the `ai` row.
  Desktop keeps API keys and header values in the OS store under the profile id, out of the renderer's reach,
  so a generic write must not move or drop a profile (`docs/specs/AI-PROVIDERS.md` (§Storage)).
  Mobile keeps them in its platform vault (the Android Keystore or the iOS Keychain) the same way, through the same
  repo code.
  Web keeps keys in the same browser database as the profile, so its generic write still writes profiles.

## Why

Rust is the better choice for backend code in general, so it stays the desktop backend on its merits.
It started as the backend of a Tauri desktop app and was kept on purpose when the desktop shell moved to Electron.
The obvious alternative, running the web TypeScript repos in Electron's main process, is rejected for that reason.
The cost is accepted: every schema or domain change lands in both languages.

## Applies when

- A change touches both the TypeScript domain and `koloda`, including AI providers and schema.
- A change touches web or desktop persistence ownership.
- `agents/ADD-AI-PROVIDER.md` and `agents/DB.md` stay the how-to.
- A single-file quirk does not need this file.
  UI that only uses the `Queries` contract does not need it either.

## Rejected designs

- No single validator, whether Rust rules compiled to WASM for the renderer or Zod generated from the Rust types —
  each runtime needs its own rules: forms validate per field in Zod, and sync apply validates in Rust.
- No shared `.sql` files for repo queries — the reads both hosts run are assembled at run time
  (deck `IN` lists, FSRS state constants), the hosts bind parameters differently, and the writes differ by sync capture.

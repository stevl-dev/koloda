# koloda

Rust backend of the native hosts, desktop and mobile (domain, repos, SQLite/Refinery, secrets).
Not the TypeScript apps and not `@koloda/db-sqlite`.
Not an npm package — consumed by the desktop addon (NAPI) and the phone's façade (UniFFI).

## Where it sits

Consumed by `crates/koloda-host`, the desktop addon (`apps/electron/src-rust`),
and the phone's façade (`apps/mobile/src-rust`).
TS apps reach its repos through the data commands of `crates/koloda-host` (`docs/decisions/HOST-COMMANDS.md`).
Mirrors `@koloda/srs` + `@koloda/app` domain types and the repo surface of `@koloda/db-sqlite`.
`get_conversations` returns list items from the `has_turns` and `is_unread` columns, as `@koloda/db-sqlite` does.
TS computes both from `state` on each save (`libs/app` invariant); Rust stores them as given and never reads `state`.
Rust is the source of truth for the AI provider enum and secrets redaction; `@koloda/ai` mirrors those.

## Architectural Map

- Domain: `domain/` — entries (content and tags), cards (`CardState`), shared FSRS progress validators (`progress`),
  decks, templates, algorithms/`AlgorithmFSRS`, lessons, reviews, FSRS weight optimization (`optimizer`, Rust-only;
  `docs/decisions/FSRS-OPTIMIZER.md`),
  conversations (opaque `state`), settings slices (`LearningDefaults`, `DailyLimits`),
  `ai`, attachments (format sniffing, size caps per kind), timestamp serde (`time`).
- Repos: `repo/` — SQLite repos parallel to `@koloda/db-sqlite` (plus AI secrets redaction/reconstruction).
  Owns `rusqlite` adapters (e.g. `FromSql` for `SettingsName`).
  `repo/attachment_bytes.rs` is the only reader and writer of `conversation_attachment_bytes` and the
  `<database file name>.media` folder of card media (`docs/decisions/MEDIA-STORAGE.md`).
  The `attachment_bytes` table holds the web host's card images; this crate leaves it unused.
  `repo/conversation_attachments.rs` is the device-local store of files attached in the assistant.
  `repo/sync/` owns the `sync_*` tables.
  Its module map is the `repo/sync/mod.rs` rustdoc; how each sync path works is in `src/repo/sync/README.md`.
- App runtime: `app/` — DB connection (`parse_json_column` for JSON TEXT columns),
  init/seed, secrets, clock/UUID helpers.
  Secrets live in the OS vault: `keyring` on macOS and Linux, Credential Manager on Windows.
  On iOS and Android they live in a store the host registers at startup (`register_host_secret_store`).
- Shared errors: `app::error` (`AppError` + `error_codes`) is the intentional crate-wide error type.
  Domain validation returns it so codes stay aligned with `@koloda/app`; domain must not import `rusqlite`.
- Migrations: `migrations/` — owned Refinery SQL embedded via `embed_migrations!`.
  Product SQL source for both hosts (`agents/DB.md`).
- TS types: the `ts` feature derives `ts_rs::TS` on the domain types the data commands take and return;
  `crates/koloda-host` exports them with its command map (`bun run gen:host-types`).
  Only that exporter enables the feature.

### Does NOT own (prevent scope creep)

- React UI or TanStack Query — TS libs and apps
- Web SQLite / IndexedDB — `@koloda/db-sqlite`
- Vercel AI SDK streaming — `@koloda/ai`

## Read next

- `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` (§Persistence owners) — why this crate exists beside the TS domain;
  the section covers desktop vs web SQLite ownership
- `agents/DB.md` — schema workflow; Rust owns the embedded desktop migrations
- `agents/ADD-AI-PROVIDER.md` — Rust domain + repo + secrets redaction
- `agents/ADD-HOTKEY.md` — `domain/settings_hotkeys.rs`
- `agents/BACKWARDS-COMPATIBILITY.md` — pre-release; no compat shims
- `libs/assistant/README.md` — save-queue and shutdown invariants the desktop repo must uphold

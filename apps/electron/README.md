# @koloda/electron

Electron host: the main process, the preload bridge, and the Rust NAPI addon that owns the desktop database.
No UI — the renderer is `apps/electron-react`; no domain logic — that lives in `crates/koloda`.
Role: product, with `apps/electron-react` (see `docs/decisions/APP-ROLES.md`).

## Where it sits

Owns the window, app lifecycle, and every main-process IPC channel (`IPC.md`).
Data access and AI provider calls happen here; AI secrets never reach the renderer.
The addon (`src-rust/`) is a thin `koloda` façade.
The TS/Rust mirroring rationale is `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`.

## How to run

- `nx run @koloda/electron:serve` — dev: boots the renderer dev server,
  builds the Rust addon, compiles the preload, launches Electron.
  One process runs per user-data directory: while the installed app runs, a dev launch focuses it and exits.
  Set `KOLODA_USER_DATA` to run both.
- `nx run @koloda/electron:build` — packaged installer via electron-builder into `dist-pack/`
- `nx run @koloda/electron:build-rust` — `cargo build` of the addon plus copy into `dist/`
- `nx run @koloda/electron:test-rust` — the addon's Rust tests; `bun run check:push` runs them
- `nx run @koloda/electron:test` — unit + renderer unit + e2e; `-c unit` / `-c e2e` select a subset
- `nx run @koloda/electron:typecheck`

## Architectural Map

- Main: `src/main.ts` — bootstrap only: user-data paths (`KOLODA_USER_DATA` override; per-platform
  defaults), native addon loading, IPC registration, window creation.
  The defaults are `~/.local/share/koloda` on Linux, `~/Library/Application Support/koloda` on macOS,
  and `%LOCALAPPDATA%\koloda` on Windows.
  The app lifecycle: one instance per user-data directory, where a second launch focuses the first.
  On macOS a dock click reopens a closed window, and a quit request quits once the last window has closed.
  Packaged builds replace Electron's default menu: macOS keeps the app, Edit, and Window menus, and other platforms
  get none, so there is no reload, DevTools, or menu zoom.
  `src/env.ts` holds the dev flag and the main entry dir behind dev/packaged path joins.
- Window: `src/window.ts` — hidden-titlebar window creation, packaged-mode reload blocking,
  titlebar overlay/button metrics, close-coordination wiring.
- Window state & UI prefs: `src/window-state.ts` / `src/ui-prefs.ts` — `window-state.json` bounds and
  `ui-prefs.json` colors persisted in user data.
- Window IPC: `src/window-ipc.ts` — `window:*` channels plus the shutdown ack. See `IPC.md`.
- Data IPC: `src/data-ipc.ts` — one channel per `renderer` data command of `crates/koloda-host`, forwarded to the
  addon's `call`. See `IPC.md`.
- AI IPC: `src/ai-ipc.ts` — model listing, streaming chat with per-request abort, main-side tool executor. See `IPC.md`.
- Media IPC: `src/media-ipc.ts` — adds card files by path or in runs, and fetches a pasted image URL in main.
  See `IPC.md`.
- Media scheme: `src/media-protocol.ts` — serves stored card files at `koloda-media://<id>`. See `IPC.md`.
- Sync IPC: `src/sync-ipc.ts` — the sync engine's commands, its events forwarded to every window, a nudge on resume.
  See `IPC.md`.
- Optimizer IPC: `src/optimizer-ipc.ts` — FSRS optimization runs and cancels, progress to the requesting window.
  See `IPC.md`.
- Close handshake: `src/window-close-coordinator.ts` — a shutdown request/ack bounded by the renderer's flush budget
  plus IPC slack (`WINDOW_CLOSE_SHUTDOWN_TIMEOUT_MS`), so the renderer flushes before destroy.
- Preload: `src/preload.ts` — `contextBridge` exposes `electronAPI`:
  generic `invoke`/`on`, `getPathForFile`, and `webFrame` zoom controls, checked against `ElectronBridge` from
  `@koloda/native-ipc`.
- Rust addon: `src-rust/` — `koloda-electron` cdylib;
  `KolodaDb` NAPI façade over `koloda` (SQLite at `<userData>/koloda.db`).
  Methods return Promises.
  Data commands run on one dedicated database thread, in call order, except the two that add a card file:
  those run on a media thread, so a large copy does not hold up the rest.
  It runs the shared sync host (`koloda_host::sync`) on the same database; its host calls that wait on the
  network run on a sync thread of their own, and product writes tell it to sync.
  `src-rust/src/sync.rs` is the desktop's event sink, which calls the renderer's listener.
  It runs FSRS optimization through the shared optimizer host (`koloda_host::optimizer`) on a thread of its own,
  and reports its progress to the window that started it.
  `src-rust/src/e2e_secrets.rs`, in debug builds only, keeps secrets in the file `KOLODA_E2E_SECRETS` names,
  for `apps/electron-e2e`.
- Bundling scripts: `scripts/` —
  - `bundle-main.ts` — rolldown bundle of `src/main.ts` to a single CJS `dist/main.cjs` for the release asar
    (AI SDK deps inlined; `import.meta` remapped to CJS equivalents)
  - `copy-native-addon.ts` — copies the cargo-built addon into `dist/` (honors `CARGO_TARGET_DIR`):
    the release build for `build-rust`, which `serve` and `build` depend on, and a debug build for
    `apps/electron-e2e`
- Packaging: `electron-builder.yml` — `dist/` flattened into the asar root beside `preload.js` and the `.node` addon,
  the built renderer included from workspace `dist/apps/electron-react` as extra resources;
  NSIS (win), dmg/zip (mac), AppImage/deb (linux).

### Does NOT own (prevent scope creep)

- UI and routes — `apps/electron-react`
- Domain, validation, scheduling — `crates/koloda` (mirrors `@koloda/srs` / `@koloda/app`)
- AI SDK shaping, budgets, and provider clients — `@koloda/ai` (main only hosts them)
- E2E — `apps/electron-e2e`

## Read next

- `IPC.md` — the full renderer ↔ main channel contract
- `apps/electron-react/README.md` — the renderer
- `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` — why TS and Rust both exist
- `agents/RUST.md` — the domain crate below the addon

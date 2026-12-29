# Koloda

Local-first spaced repetition software powered by the
[FSRS](https://github.com/open-spaced-repetition/ts-fsrs) algorithm.

The desktop app is the product.
The mobile app is a work in progress.
The live demo is a browser build for trying it out: data stays in that browser and has no backup or export,
and some desktop features are not available there.

> This project is in early stages. API and schema are subject to change.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh)
- [Rust toolchain](https://rustup.rs) (version pinned in `rust-toolchain.toml`; rustup installs it on first build)
- [cargo-nextest](https://nexte.st) for the Rust tests: `cargo install cargo-nextest@0.9.154 --locked`

```bash
bun install
```

### Dev server (desktop — Electron)

```bash
nx serve electron
```

### Build (desktop — Electron)

```bash
nx build electron
```

Desktop data lives in the per-platform user-data directory (`~/.local/share/koloda` on Linux).
Set `KOLODA_USER_DATA` to use another directory.

### Sync server

Devices on the desktop and mobile apps can sync through a self-hosted server.
Setup, Docker, and the CLI are in [`crates/koloda-server/README.md`](crates/koloda-server/README.md).

## Tech Stack

- Nx monorepo with Bun as package manager
- **Frontend**: Vite, React, TanStack Router
- **Web**: wa-sqlite (in-browser SQLite via IndexedDB)
- **Desktop**: Electron + Rust NAPI + SQLite
- **Mobile** (work in progress): React Native on Expo + Rust UniFFI + SQLite
- **Testing**: Vitest (unit), Jest (mobile unit), Playwright (E2E), Cargo (Rust)

## Testing

```bash
# TypeScript unit tests (libs tagged type:lib)
bun run test:libs

# Desktop: Electron IPC unit tests + Playwright e2e
nx test electron
nx run @koloda/electron:test:unit
nx run @koloda/electron:test:e2e

# Web Playwright e2e (also runs on the pages deploy)
nx run web-e2e:e2e

# Repo checks: format (dprint), docs rules (paths, spec shape, § pointers), markdown line length (advisory),
# workspace layers and test type-check coverage, unused exports, files, and dependencies (knip),
# i18n catalogs, generated host command types and phone bindings up to date, TS and Rust gates
bun run check:format
bun run check:docs
bun run check:markdown
bun run check:workspace-deps
bun run check:dead-code
bun run check:i18n
bun run check:host-types
bun run check:mobile-bindings
bun run check:ts
bun run check:rust

# Rust (workspace: koloda, koloda-host, koloda-sync-proto, koloda-server, koloda-sync,
# the Electron NAPI crate, and the mobile UniFFI crates)
cargo nextest run --workspace
```

## Project Structure

```
apps/
  web/                    # SQLite web host
  web-e2e/                # E2E tests for web host (Playwright)
  electron/               # Desktop main process (Electron / Rust NAPI)
  electron-react/         # Desktop renderer (React / Electron)
  electron-e2e/           # E2E tests for desktop app (Playwright)
  mobile/                 # Mobile app, work in progress (React Native / Expo / Rust UniFFI)
  design-system/          # Dev-only catalog of the UI library in every color theme
libs/
  ai/                     # Domain lib for AI features
  ai-react/               # AI features React UI
  app/                    # Generic app infrastructure (error types, utilities, interface settings)
  app-react/              # App shell, routing, global hooks
  assistant/              # Assistant application layer (run execution, save scheduling)
  assistant-react/        # Assistant chat React UI
  core-react/             # Shared React infrastructure (queries, hooks, atoms)
  db-sqlite/              # SQLite persistence (web)
  e2e/                    # Shared Playwright helpers (web and desktop)
  native-host/            # JS side of the native hosts' data commands (desktop and mobile)
  native-ipc/             # Desktop IPC contract (renderer and main)
  settings/               # Settings row registry (Zod)
  settings-react/         # Global settings screens
  srs/                    # SRS domain logic
  srs-react/              # SRS domain React UI
  ui/                     # Styles and UI primitives
crates/
  koloda/                 # Rust backend for desktop and mobile (domain, repos, SQLite/Refinery, secrets)
  koloda-host/            # Data commands and sync/optimizer hosts shared by the desktop addon and mobile
  koloda-server/          # Sync server (spaces, devices, envelope log)
  koloda-sync/            # Sync engine on native devices (server calls, sync cycle)
  koloda-sync-proto/      # Sync wire protocol shared by devices and the server
docs/
  specs/                  # Functional specs (user-visible behavior)
  decisions/              # Architecture decisions
  help/                   # Help topics the assistant reads (desktop and mobile)
agents/                   # Guides for coding agents; routing starts at INDEX.md
tasks/                    # Task files for planned work
tools/                    # Repo checks, generators, and scripts (landing, push gate, workspace layers, markdown, i18n)
```

Agent routing starts at `agents/INDEX.md`.
Architecture decisions are in `docs/decisions/`. Rules: `agents/DECISIONS.md`.
Functional specs are in `docs/specs/`.

# Agent Guide Index

Routes that a file name does not give away.
Guides hold what the code cannot tell; read what helps.

- A feature's spec is `docs/specs/<TOPIC>.md`. Start with one, and add a sibling its Scope points at when needed.
- A recipe is `agents/ADD-*.md`: AI provider, assistant tool, color theme, hotkey, host command.
- A schema change is `agents/DB.md`, a dependency change `agents/DEPENDENCIES.md`.
- Editing `docs/specs/`, `docs/decisions/`, or any markdown: `agents/FUNCTIONAL-SPECIFICATIONS.md`,
  `agents/DECISIONS.md`, `agents/MARKDOWN.md`.
- A cited section (`§Name`) is all you need to load.
  `crates/koloda-sync-proto/PROTOCOL.md` is too long to load whole; with any part of it load §Rejected designs.
- A task file's `Guides:` line records its routes. Check overlap first: `agents/TASKS.md` (§Session protocol).

## Authoring

| Change type | Include in the prompt |
| --- | --- |
| Any TS or React edit | `agents/CODE-STYLE.md`, `agents/CODE-DOCUMENTATION.md` |
| Any Rust edit | `agents/CODE-DOCUMENTATION.md` |
| Change adds or edits tests | add `agents/TESTING.md` |
| Edit touches `className` | add `agents/CSS.md` |
| Add, move, or drop a backlog item or its brief (`tasks/BACKLOG.md`) | `agents/TASKS.md` (§Backlog), `agents/MARKDOWN.md` |
| Assistant conversation list (create, name, unread, clone, delete) | `docs/specs/ASSISTANT-CONVERSATION-LIST.md`, `agents/ASSISTANT-MAP.md` |
| Assistant chat (anything else) | `agents/ASSISTANT-MAP.md` (it routes to one spec and what else the task touches) |
| Move a card or entry between decks, change an entry's template, or move a card to another entry or layout | `docs/specs/ENTRIES.md`, `docs/decisions/FIXED-CARD-PARENTS.md` |
| Card images (insert, formats, where they show) | `docs/specs/MEDIA.md` |
| Math in markdown (delimiters, KaTeX, cloze inside a formula) | `docs/specs/MATH.md`, `libs/srs/README.md` |
| FSRS optimizer (fitting weights to reviews; `optimizer` modules in `crates/koloda`) | `docs/decisions/FSRS-OPTIMIZER.md`, `docs/specs/ALGORITHMS.md`, `agents/RUST.md` |
| Add a write, a query key, or a query that reads another kind's rows | `docs/decisions/CACHE-REFRESH.md` |
| Card media storage (attachments, hash ids, byte store) | `docs/decisions/MEDIA-STORAGE.md`, `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` |
| Add a persisted setting, store, cache, or table; add a syncable kind or field group; add a host that persists data; choose global vs device-local | `docs/decisions/STORAGE-BUCKETS.md` |
| Sync modules in `crates/koloda` (`src/repo/sync/`: capture, apply, push, restore, join, backfill) | `crates/koloda/src/repo/sync/README.md`, `crates/koloda-sync-proto/PROTOCOL.md`, `agents/RUST.md` |
| Change inside `crates/koloda` (Rust domain, repos, settings slices, FSRS, reviews) | `agents/RUST.md`, `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` |
| Sync wire protocol (envelope, field-group registry, clock, codecs; `crates/koloda-sync-proto`) | `crates/koloda-sync-proto/PROTOCOL.md`, `crates/koloda-sync-proto/README.md` |
| Sync engine on native devices (`crates/koloda-sync`: cycle, runner, pairing, fork, restore, attachments) | `crates/koloda-sync/README.md`, `crates/koloda-sync-proto/PROTOCOL.md` |
| Mobile app (`apps/mobile`, its façade crate `apps/mobile/src-rust`, `@koloda/mobile-native`) | `apps/mobile/README.md`, `docs/decisions/MOBILE-HOST.md`, `agents/VERIFY.md` |
| Desktop Rust addon (`apps/electron/src-rust`, hosts the sync engine) | `apps/electron/README.md`; add `apps/electron/IPC.md` when a channel changes |
| Native host data command (`crates/koloda-host`, its generated TS types) | `crates/koloda-host/README.md`, `docs/decisions/HOST-COMMANDS.md`, `libs/native-host/README.md` |
| Sync server (`crates/koloda-server`: routes, envelope log, pairing, quotas, backup, restore, CLI) | `crates/koloda-server/README.md`, `crates/koloda-sync-proto/PROTOCOL.md` |
| Sync server database (`crates/koloda-server/src/migrations/server/`, `space/`; not the desktop series, so not `DB.md`) | `crates/koloda-server/README.md` (§Data directory); add `crates/koloda-sync-proto/PROTOCOL.md` when devices see the change |
| Docker image or compose example (`crates/koloda-server/Dockerfile`, `deploy/`, `.dockerignore`) | `crates/koloda-server/README.md` (§Docker) |
| Sync screens, sync status, joining and leaving a space (desktop and phone) | `docs/specs/SYNC.md`, `agents/I18N.md`; add `apps/mobile/README.md` and `docs/decisions/MOBILE-HOST.md` for the phone's screen |
| Design system app (`apps/design-system`: theme switcher, layout shell, catalog pages) | `apps/design-system/README.md`, `agents/CSS.md` |
| Interface settings change (language, scheme, themes, motion) | `docs/specs/INTERFACE-SETTINGS.md`, `agents/I18N.md` |
| App shell layout (narrow/wide, drawer, nav) | `agents/LAYOUT.md`, `agents/CSS.md`; add `docs/specs/INTERFACE-SETTINGS.md` when the change is an interface setting |
| User-visible behavior (UI copy, flows, settings the user touches) | area primary spec (or `agents/ASSISTANT-MAP.md` for assistant), `agents/VERIFY.md`, `agents/I18N.md` when a string is added or changed, plus the usual CODE-STYLE / CODE-DOCUMENTATION as for any TS/React edit |
| Write or update a functional spec | `agents/FUNCTIONAL-SPECIFICATIONS.md`, `agents/MARKDOWN.md`, `docs/decisions/SPECS-AS-ASSISTANT-HELP.md` |
| Write or update an assistant help topic (`docs/help/`, or the phone's `docs/help/mobile/`) | `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`, `agents/MARKDOWN.md`, the specs it points at |
| Playwright e2e suites (`apps/web-e2e`, `apps/electron-e2e`, `libs/e2e`) | `apps/web-e2e/README.md` or `apps/electron-e2e/README.md`, `libs/e2e/README.md`, `agents/VERIFY.md` |
| Desktop IPC channel (renderer ↔ main; `libs/native-ipc`) | `apps/electron/IPC.md`, `libs/native-ipc/README.md` |
| CI workflows, nightly run, push gate, agent check, landing (`.github/workflows/`, `.github/actions/`, `tools/land.ts`, `tools/check-push.ts`, `tools/check-changed.ts`, `tools/check-affected.ts`) | No guide yet. `AGENTS.md` (§Landing) is always loaded; add `agents/TASKS.md` (§Done) when the change touches the task gate in `tools/land.ts`. The workflow files and `tools/` are the reference |
| Workspace dependency layers (`tools/workspace-deps/`, `bun run check:workspace-deps`) | No guide yet. `tools/workspace-deps/layers.ts` is the table; each lib's `README.md` "Where it sits" and "Does NOT own" give its boundaries |
| Other `tools/` files (pre-commit hook, vitest config, theme-boot Vite plugin) | No guide yet. The files are the reference; the theme-boot `SURFACE` map is in `agents/ADD-COLOR-THEME.md` |

## Reviewing

Always include `agents/REVIEW.md`.
Then add the guides the Authoring table lists for the change type, so the reviewer applies the same rules as the author.
For a diff that spans several change types, take the union of their rows.

## Auditing

Include `agents/AUDIT.md` and the guides the Authoring table lists for the target.
How to bound the target is in `agents/AUDIT.md` (§Target and inputs).

Triaging a finished audit report follows `agents/TASKS.md` (§Audit-sourced tasks).

For an architecture review of one area, which may propose structural change, include `agents/ARCHITECTURE-REVIEW.md`
instead of `agents/AUDIT.md`.
It runs only when the human asks for one.

## Always-available background

Read these only when the task touches them.
Consult them yourself when a change crosses a boundary.

- `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` — why TS and Rust both exist, and who owns persistence on each host.
- `docs/decisions/HOST-COMMANDS.md` — the native hosts' data commands, defined once in Rust with generated TS types.
- `docs/decisions/APP-ROLES.md` — which apps are products and which are demos; product-only features are allowed.
- `libs/*/README.md`, `apps/*/README.md`, `crates/*/README.md` — per-package "Where it sits" and "Does NOT own" boundaries.
- `apps/electron/IPC.md` — the desktop renderer ↔ main IPC channel contract.

## Rule to remember

Minimal context is the goal.
If a guide is not relevant to the task, do not include it; if one turns out to help, read it.
This index helps you omit, not pile on.
A spec that is only linked from the primary spec is not in the prompt until the task actually needs it.
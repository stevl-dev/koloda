# Agent Guide Index

Routing table for agents.
Pick the minimal set of guides for a task, so a narrow change does not load the whole area.

`AGENTS.md` holds only the rules every change needs, such as how changes reach `main`.
Agents load it on their own.
Everything else is routed here.
Include only the guides the task needs.
This file tells you which those are.

## How to use

Find your change type in the table.
Read the listed guides, plus the task description.
The guides hold what the code cannot tell; read whatever code and background helps beside them.
For an audit, use the Auditing section, not the Authoring table alone.
A task file's `Guides:` line records the set it was routed to; re-route here only when its scope changes.

Before routing a change, check in-flight tasks for overlap: `agents/TASKS.md` (§Session protocol), step 1.

Load one primary spec, not a cluster.
If the task crosses that spec's stated out-of-scope, add the sibling it names.
Do not add the rest of the area by default.
When the change edits a file under `docs/specs/`, also include `agents/FUNCTIONAL-SPECIFICATIONS.md`.
When the change edits a file under `docs/decisions/`, also include `agents/DECISIONS.md`.

The listed files are relative to the repo root.

Long guides are routed by section.
When a row or another guide cites a section (`§Name`), load only that section:
its heading and the text up to the next heading of the same level.
`crates/koloda-sync-proto/PROTOCOL.md` is the main case, and it is too long to load whole.
A change that loads any part of it also loads its §Rejected designs.
When a row names the file without a section, find the headings that match the change,
read those, and stay out of the rest.

## Authoring

| Change type | Include in the prompt |
| --- | --- |
| Any TS or React edit | `agents/CODE-STYLE.md`, `agents/CODE-DOCUMENTATION.md` |
| Any Rust edit | `agents/CODE-DOCUMENTATION.md` |
| Change adds or edits tests | add `agents/TESTING.md` |
| Edit touches `className` | add `agents/CSS.md` |
| Split multi-commit work into a plan (feature, audit report) | `agents/IMPLEMENTATION-PLAN.md`, `agents/TASKS.md`, plus the area guides the work needs |
| Start or continue a task file | the task file, `agents/TASKS.md` |
| Add, move, or drop a backlog item or its brief (`tasks/BACKLOG.md`) | `agents/TASKS.md` (§Backlog), `agents/MARKDOWN.md` |
| Add an AI provider | `agents/ADD-AI-PROVIDER.md`, `docs/specs/AI-PROVIDERS.md`, `docs/specs/AI-MODEL-INPUT.md`, `agents/CODE-STYLE.md`, `agents/CODE-DOCUMENTATION.md`, `agents/I18N.md`, `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` |
| Add an assistant tool | `agents/ADD-ASSISTANT-TOOL.md`, `docs/specs/ASSISTANT-DATA-ACCESS.md`, `docs/specs/ASSISTANT-TOOL-ACTIVITY.md`, `agents/CODE-STYLE.md`, `agents/CODE-DOCUMENTATION.md`, `agents/I18N.md` |
| Add a native host data command | `agents/ADD-HOST-COMMAND.md`, `docs/decisions/HOST-COMMANDS.md`, `crates/koloda-host/README.md`, `agents/RUST.md` |
| Assistant conversation list (create, name, unread, clone, delete) | `docs/specs/ASSISTANT-CONVERSATION-LIST.md`, `agents/ASSISTANT-MAP.md` |
| Assistant chat (anything else) | `agents/ASSISTANT-MAP.md` (it routes to one spec and the files) |
| Entries (content, which cards an entry has, add/edit/delete) | `docs/specs/ENTRIES.md` |
| Cards (state, scheduling, reset, preview, views) | `docs/specs/CARDS.md` |
| Move a card or entry between decks, change an entry's template, or move a card to another entry or layout | `docs/specs/ENTRIES.md`, `docs/decisions/FIXED-CARD-PARENTS.md` |
| Card images (insert, formats, where they show) | `docs/specs/MEDIA.md` |
| Decks (create, edit algorithm/template, delete) | `docs/specs/DECKS.md` |
| Lessons overview, today's progress, starting a lesson, lesson hotkeys | `docs/specs/LESSONS.md` |
| Lesson session (init, amounts, studying, field operations, grading, learn-ahead, progress, completion) | `docs/specs/LESSON-SESSION.md` |
| Onboarding (the intro lesson, its invitation, the device's onboarding state) | `docs/specs/ONBOARDING.md` |
| Statistics (page, filters, charts, the statistics read on both hosts) | `docs/specs/STATISTICS.md` |
| Templates (fields, layout, locking) | `docs/specs/TEMPLATES.md` |
| Algorithms / presets | `docs/specs/ALGORITHMS.md` |
| FSRS optimizer (fitting weights to reviews; `optimizer` modules in `crates/koloda`) | `docs/decisions/FSRS-OPTIMIZER.md`, `docs/specs/ALGORITHMS.md`, `agents/RUST.md` |
| Learning settings (defaults, daily limits, day boundary, learn-ahead limit) | `docs/specs/LEARNING-SETTINGS.md` |
| Add a write, a query key, or a query that reads another kind's rows | `docs/decisions/CACHE-REFRESH.md` |
| Database schema change | `agents/DB.md`, `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` |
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
| Add a color theme | `agents/ADD-COLOR-THEME.md`, `docs/specs/INTERFACE-SETTINGS.md` |
| Design system app (`apps/design-system`: theme switcher, layout shell, catalog pages) | `apps/design-system/README.md`, `agents/CSS.md` |
| Interface settings change (language, scheme, themes, motion) | `docs/specs/INTERFACE-SETTINGS.md`, `agents/I18N.md` |
| App shell layout (narrow/wide, drawer, nav) | `agents/LAYOUT.md`, `agents/CSS.md`; add `docs/specs/INTERFACE-SETTINGS.md` when the change is an interface setting |
| User-visible behavior (UI copy, flows, settings the user touches) | area primary spec (or `agents/ASSISTANT-MAP.md` for assistant), `agents/VERIFY.md`, plus the usual CODE-STYLE / CODE-DOCUMENTATION as for any TS/React edit |
| Add a hotkey | `agents/ADD-HOTKEY.md`, `docs/specs/HOTKEYS.md`, `agents/I18N.md` |
| Write or update a functional spec | `agents/FUNCTIONAL-SPECIFICATIONS.md`, `agents/MARKDOWN.md`, `docs/decisions/SPECS-AS-ASSISTANT-HELP.md` |
| Write or update an assistant help topic (`docs/help/`, or the phone's `docs/help/mobile/`) | `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`, `agents/MARKDOWN.md`, the specs it points at |
| Write or update a decision | `agents/DECISIONS.md`, `agents/MARKDOWN.md` |
| Write or update any markdown | `agents/MARKDOWN.md` |
| Playwright e2e suites (`apps/web-e2e`, `apps/electron-e2e`, `libs/e2e`) | `apps/web-e2e/README.md` or `apps/electron-e2e/README.md`, `libs/e2e/README.md`, `agents/VERIFY.md` |
| Desktop IPC channel (renderer ↔ main; `libs/native-ipc`) | `apps/electron/IPC.md`, `libs/native-ipc/README.md` |
| CI workflows, nightly run, push gate, agent check, landing (`.github/workflows/`, `.github/actions/`, `tools/land.ts`, `tools/check-push.ts`, `tools/check-changed.ts`, `tools/check-affected.ts`) | No guide yet. `AGENTS.md` (§Landing) is always loaded; add `agents/TASKS.md` (§Done) when the change touches the task gate in `tools/land.ts`. The workflow files and `tools/` are the reference |
| Add or upgrade a dependency (npm package, crate, Bun, Rust toolchain) | `agents/DEPENDENCIES.md` |
| Workspace dependency layers (`tools/workspace-deps/`, `bun run check:workspace-deps`) | No guide yet. `tools/workspace-deps/layers.ts` is the table; each lib's `README.md` "Where it sits" and "Does NOT own" give its boundaries |
| Other `tools/` files (pre-commit hook, vitest config, theme-boot Vite plugin) | No guide yet. The files are the reference; the theme-boot `SURFACE` map is in `agents/ADD-COLOR-THEME.md` |

## Reviewing

Always include `agents/REVIEW.md`.
Then add the guides the Authoring table lists for the change type, so the reviewer applies the same rules as the author.
For a diff that spans several change types, take the union of their rows.

## Auditing

Include `agents/AUDIT.md`.
It lists the other guides an audit loads and how to bound its target: `agents/AUDIT.md` (§Target and inputs).

Planning work from a finished audit report is still the Authoring row for a multi-commit plan.

For an architecture review of one area, which may propose structural change, include `agents/ARCHITECTURE-REVIEW.md`
instead of `agents/AUDIT.md`.
It runs only when the human asks for one.

## Always-available background

Read these only when the task touches them.
Consult them yourself when a change crosses a boundary.

- `agents/BACKWARDS-COMPATIBILITY.md` — deletion policy, no shims.
- `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` — why TS and Rust both exist, and who owns persistence on each host.
- `docs/decisions/HOST-COMMANDS.md` — the native hosts' data commands, defined once in Rust with generated TS types.
- `docs/decisions/APP-ROLES.md` — which apps are products and which are demos; product-only features are allowed.
- `libs/*/README.md`, `apps/*/README.md` — per-package "Where it sits" and "Does NOT own" boundaries.
- `apps/electron/IPC.md` — the desktop renderer ↔ main IPC channel contract.

## Rule to remember

Minimal context is the goal.
If a guide is not relevant to the task, do not include it; if one turns out to help, read it.
This index helps you omit, not pile on.
A spec that is only linked from the primary spec is not in the prompt until the task actually needs it.
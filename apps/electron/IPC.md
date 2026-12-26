# Electron IPC Surface

The channel contract between the desktop renderer (`apps/electron-react`) and this main process.
Update this file in the same change as any handler.

All renderer-to-main calls go through one `window.electronAPI.invoke(cmd, args)` from the preload.
The bridge's shape is `ElectronBridge` in `@koloda/native-ipc`: the preload's object `satisfies` it through a
type-only import (erased when swc compiles the preload standalone), and the renderer's `window` global uses it.
Its `invoke` is untyped transport.
The renderer wraps it in a typed `invoke` (`apps/electron-react/src/app/electron.ts`) whose
channel keys, args, and results are enforced by the contract below.
Main-to-renderer pushes arrive on `window.electronAPI.on(channel, callback)` subscriptions.

## Conventions

- Errors cross as thrown `Error` messages containing JSON `{ code, details }` (AppError / AIError codes).
  The renderer bridge re-parses them into `AppError` / `AIError`.
- Values crossing the Rust boundary follow the NAPI wire format (`toWire`/`fromWire` in the renderer).
  A `Date` goes to Rust as epoch ms, and a `BigInt` is bounds-checked to a safe integer.
  Rust returns timestamps as RFC 3339 strings.
  The renderer revives a string to a `Date` only under the shared `TIMESTAMP_FIELD_KEYS` (`@koloda/app/db`),
  and never inside a conversation's `state`; a timestamp under any other key stays a string.
  Attachment bytes cross as base64 strings; `toWire` would walk a `Uint8Array` as a plain object.
- A data command takes its argument as the plain object, not wrapped in `{ params }` or `{ data }`.
  The AI, media, sync, and optimizer commands keep their own shapes.
- Channel names and arg/result shapes are machine-checked against the `DataIpc` contract in `libs/native-ipc`
  (`@koloda/native-ipc`), which both processes compile against. The contract covers every data, AI, media, sync,
  and optimizer command.
  Its `PushIpc` map ties each push channel to its payload: `AiStreamEvent` on `AI_STREAM_CHANNEL` (`ai:stream`),
  `AiSettingsSavedEvent` on `AI_SETTINGS_SAVED_CHANNEL` (`ai:settings-saved`), `SyncEvent` on `SYNC_EVENT_CHANNEL`
  (`sync:event`), `OptimizerProgressEvent` on `OPTIMIZER_PROGRESS_CHANNEL` (`optimizer:progress`), and no payload on
  `APP_SHUTDOWN_REQUEST_CHANNEL`.
  Main sends through `sendPush` (`src/ipc-handlers.ts`) and the renderer listens through `subscribe` (`electron.ts`),
  both typed by that map.
  The window and close-handshake commands are in its `WindowIpc` map, with their payload types.
- Main registers every handler through `handleIpc` (`src/ipc-handlers.ts`), which checks the sender first.
  Each module names its channel union, so a channel with no handler, or a handler for no channel, fails the build.

## Data Commands

The data commands are defined once in `crates/koloda-host` (`docs/decisions/HOST-COMMANDS.md`); their list, with
each command's sync flag and exposure, is `HOST_COMMANDS` in `libs/native-host/src/generated/HostCommandList.ts`.

- `src/data-ipc.ts` registers one channel per `renderer` command, named after it (`update_template`), all through
  one forwarder to the addon's `call(name, args)`.
- The addon runs the command on its database thread, in call order, and, for a product write, tells the sync engine.
  `add_attachment` and `add_attachment_file` copy a whole card file, so they run on a media thread of their own.
  Only their caller orders them after or before other commands, by awaiting them.
- A command with no argument takes `null`, and one with no result answers `null`.
- Attachment bytes cross as base64 both ways: `get_conversation_attachment` returns the metadata with `bytes`, or
  `null`; `add_attachment` and `add_conversation_attachment` take `{ bytes, width?, height? }`.
  Card attachments go out by the media scheme alone (§Media Scheme), and come in from the renderer by path.

`get_ai_profile_secrets` is `main-only`: it has no channel, and only `ai-ipc.ts` calls it.
`add_attachment_file` is `main-only` too: only `media-ipc.ts` calls it, for a path it checked.
So is `add_attachment`: only `media-ipc.ts` calls it, with the bytes of a link embed it fetched.
So is `get_attachment_file`: only the media scheme calls it (§Media Scheme).
Secrets load main-side only; see the AI streaming section.

## AI Streaming (`src/ai-ipc.ts`)

The three commands and the `AiStreamEvent` union are part of the `DataIpc` contract in
`@koloda/native-ipc`; this section records the behavior around them.

- `cmd_ai_list_models` `{ profileId }` — model list; secrets load in main, never cross IPC.
- `cmd_ai_chat_stream` `{ requestId, profileId, request }` — returns immediately; the run streams events
  on the `ai:stream` channel (`AI_STREAM_CHANNEL` from the contract), all keyed by `requestId`:
  - `chunk` — a `ChatStreamChunk`: an assistant text or reasoning delta, or `stepBudgetReached` once the tool-step
    budget ends the run
  - `toolCall` — the model invoked an assistant tool
  - `toolResult` — tool output or error text (raw errors do not survive structured clone)
  - `done` — final usage
  - `error` — `{ code, message }`; `AbortError` maps to code `aborted`, provider errors win over a racing abort
- `cmd_ai_abort` `{ requestId }` — aborts only that run (one `AbortController` per `requestId`).
  A run also aborts when its window closes or its page crashes.

Functions do not cross IPC: the renderer strips them, and main recreates the assistant tool executor
over `KolodaDb`, streaming tool events back on the same channel.
Each `change_settings` save is also pushed on `ai:settings-saved` to the window that ran it, with its changes.
That push is not keyed by `requestId` and is sent even after the run was aborted: the run's stream drops a result
that lands after an abort, so it is the only report of that save.
A request names its files by conversation file id and name; main recreates the file loader over `KolodaDb`
and reads the bytes only when it calls the provider.

## Media (`src/media-ipc.ts`)

- `cmd_add_attachment_from_url` `{ url }` — fetches an image URL in main and stores it as an attachment.
  - Only `http:` and `https:` URLs, checked on every redirect hop; no app cookies or credentials.
  - Fetched through Chromium's network stack on an in-memory session, so the system proxy and certificates apply.
  - Times out; aborts a body past the image size cap with `validation.attachments.image-too-large`.
  - Network failure, timeout, and a non-2xx status are `attachments.fetch`.
  - The bytes go through the `add_attachment` command, so the repo sniffs, hashes, and dedupes them; it takes images
    alone, so a link to audio or video is `validation.attachments.format`.
- `cmd_add_media_file` `{ path }` — adds a card file of any kind by its path, which preload reads with
  `webUtils.getPathForFile`.
  - Reads only a regular file; a folder, a device, or a missing path is `validation.attachments.format`.
  - Goes through the main-only `add_attachment_file` command, which copies the file into the media folder without
    reading it whole and checks its format and cap; none of its bytes come back.
- `cmd_add_media_run` `{ pasteId, offset, bytes, isLast }` — a pasted file with no path, in base64 runs of at most
  8 MiB, in order from offset 0.
  - Main writes the runs into a file of its own naming in `<userData>/pastes`; `pasteId` only names it.
  - The last run adds the file through `add_attachment_file` and answers the attachment; the others answer `null`.
  - A run out of order, or one past the largest cap, fails and removes what the paste held.
  - A paste with no run for 10 minutes is removed when the next run arrives, and each start empties the folder.
  - Removing a staged file is best effort and never fails the paste.

## Media Scheme (`src/media-protocol.ts`)

Not a channel: the renderer shows a card's stored images and plays its audio and video from `koloda-media://<id>`.

- Main registers the scheme as privileged before the app is ready: standard, secure, and stream.
- Its handler asks the main-only `get_attachment_file` for the file, so the page names only an id and never a path.
- `GET` and `HEAD` only; any other method is `405`.
- An id that is not 64 lowercase hex characters, or a path under it, is `400`.
- An id with no stored file is `404`.
- One `Range` of bytes is `206` with `Content-Range`; a range past the end is `416`.
  No range, or a form it does not take, is the whole file with `200`.
- Every answer carries the stored mime and `Accept-Ranges: bytes`.
- Every answer also carries `Content-Security-Policy: sandbox`, so a stored SVG opened at its URL runs no script and
  gets an opaque origin; `<img>`, `<audio>`, and `<video>` ignore it.
- The renderer's CSP allows `koloda-media:` in `img-src` beside its own images, and nothing else in `media-src`
  (`apps/electron-react/index.html`).
- `get_attachments` `{ ids }` is a plain data command: the renderer reads the rows' kinds with it first, to pick an
  image or a player.

## Sync (`src/sync-ipc.ts`)

The `koloda-sync` engine runs inside the addon on the app's database (`koloda_host::sync`, in `crates/koloda-host`).
Its host calls wait on the network, so they run on a sync thread of their own, never on the database thread.
`cmd_sync_status` only reads, so it runs on the database thread; `cmd_sync_nudge` waits on neither.
Every product write command tells the engine a local commit happened; conversations, conversation files,
AI profiles, and attachment writes capture nothing and do not.

- `cmd_sync_start` `{ starter }` — starts the engine on the first call and returns the status.
  - `starter` is the algorithm and template sync repair creates when none is left.
    The first-run seed builds the same content.
  - The background runner starts once the database is in a space; a database in no space runs nothing.
  - A later call, as after a renderer reload, only returns the status.
  - A call after a failed start starts again; until one succeeds, every other sync command fails.
- `cmd_sync_status` — the current `SyncStatus` (`@koloda/app`).
- `cmd_sync_nudge` — asks the runner to sync now; main also nudges when the system resumes.
- `cmd_sync_create_space` `{ data: { serverUrl, setupToken, spaceName, deviceName } }` — creates a space on the
  server, enrolls this database as its first device, starts the runner, and returns the status.
  The setup token is sent once and not kept.
- `cmd_sync_issue_pairing` — a pairing code for another device, the server URL, and `expiresAt` in this device's
  clock (the server's expiry minus the engine's skew estimate).
- `cmd_sync_devices` — the space's devices: `id`, `name`, `platform`, `lastSeenAt` (server time), `isRevoked`,
  `forkedFromId` and `pairedById` (each a device id or `null`), and `isSelf`.
- `cmd_sync_revoke_device` `{ id }` — revokes another device of the space.
- `cmd_sync_detach` — revokes this device and detaches the database; rows stay. Returns the status.
- `cmd_sync_preview` `{ data: { serverUrl, code } }` — the space a code would join: `spaceName`, `counts` per synced
  kind, and `bytes`. Does not use the code.
- `cmd_sync_join` `{ data: { serverUrl, code, deviceName, settings } }` — uses the code and joins, then starts the
  runner and syncs.
  `settings` seed a blank database only.
  Returns `mode` (`blank`, `untouchedSeed`, `used`, or `reattach`), `knownIds`, and the status;
  a `used` database waits for `cmd_sync_import`.
- `cmd_sync_import` `{ mode }` — `add` or `replace` for a used database that joined; returns the status.
- `cmd_sync_accept_restore` — accepts an authoritative server restore the status reports: the database discards its
  product rows and sync tables, keeps its settings, conversations, and images, and downloads the backup.
  Returns the status.
- `cmd_sync_device_name` — the OS host name, which main reads; the default name of this device.
- Engine events stream on `SYNC_EVENT_CHANNEL` (`sync:event`) to every window as a `SyncEvent`:
  - `changed` `{ kinds }` — rows of these kinds changed; the renderer refreshes the queries each kind feeds;
  - `status` `{ status }` — the status after each change of state;
  - `attachmentsFetched` `{ ids }` — these images arrived.
- An engine `error` event goes to main's log only; the status already says why sync stopped.
- Failures cross as `{ code, details }` with a `sync.*` code (`sync_error_codes` in `crates/koloda-host/src/sync.rs`),
  or the `koloda` code of a local failure.

## FSRS Optimizer (`src/optimizer-ipc.ts`)

The addon fits FSRS weights on a thread of its own, never the database or sync thread
(`docs/decisions/FSRS-OPTIMIZER.md`).
Runs queue on that thread in call order.

- `cmd_optimize_algorithm` `{ requestId, id }` — resolves when the run ends, with an `AlgorithmOptimization`
  (`@koloda/srs`): `notEnoughData`, `noImprovement`, `improved` with the new weights, or `cancelled`.
  - While it trains, `{ requestId, current, total }` progress goes on `OPTIMIZER_PROGRESS_CHANNEL`
    (`optimizer:progress`) to the window that started it, and to no other.
  - The run is cancelled when that window closes or its page crashes.
- `cmd_cancel_algorithm_optimization` `{ requestId }` — flags the run and returns at once; the run resolves as
  `cancelled`. An unknown or finished `requestId` is ignored.
- `apply_algorithm_optimization` `{ id, basedOn, weights, reschedule }` — a data command: replaces only the weights,
  records a revision by the optimizer, and recomputes the memory of the cards in the algorithm's decks.
  With `reschedule`, it also reschedules the algorithm's review cards from their recomputed memory
  (`docs/specs/ALGORITHMS.md` §Rescheduling).
  It fails with `algorithms.optimizer.stale` when the stored parameters no longer equal `basedOn`.

## Window and Lifecycle

Channel names below are exported as `WINDOW_*_CHANNEL` constants from `@koloda/native-ipc` — both
processes import them instead of repeating the literals.
The `WindowIpc` map there types each command's payload, with every field required.

- `window:maximize` (toggle) — the only window-control channel the renderer invokes;
  native overlay buttons and traffic lights handle minimize and close
- `window:set-title-bar-overlay` `{ color, symbolColor, height }` — on every platform sets the native window
  background to `color` and persists the colors to `ui-prefs.json`; off macOS it also applies the overlay
- `window:set-window-button-position` `{ titlebarHeight }` — macOS traffic lights
- Close handshake (`src/window-close-coordinator.ts`; channel names in `@koloda/native-ipc`):
  - main sends `app:shutdown-request`; the renderer interrupts and flushes, then answers `app:shutdown-ack`
  - bounded by `WINDOW_CLOSE_SHUTDOWN_TIMEOUT_MS`: the renderer's flush budget (`SHUTDOWN_FLUSH_TIMEOUT_MS` in
    `@koloda/assistant`) plus IPC slack; on timeout main saves window bounds and force-destroys
  - extra close clicks during the handshake stay deferred

## Preload Bridge (renderer-side, no main IPC)

`window.electronAPI` also exposes `getPathForFile`, which gives the path of a dropped, picked, or pasted file, or an
empty string for one that has none (§Media).
It exposes zoom controls implemented on `webFrame` in the preload:
`zoomIn` / `zoomOut` / `zoomReset` (0.5 steps, clamped to ±3), `getZoomLevel`, `setZoomLevel`,
`getZoomFactor`, and `onZoomFactorChanged`.

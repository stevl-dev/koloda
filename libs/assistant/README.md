# @koloda/assistant

Framework-free assistant application layer: per-conversation runtimes, one active run per conversation,
run-scoped AbortControllers, persistence scheduling, and graceful shutdown.
No React, no Jotai, no TanStack Query, no UI, no repository I/O.

## Where it sits

Consumed by `@koloda/assistant-react` via an application-shell engine host
(`useAssistantEngineHost`) that injects store callbacks,
a required `AssistantExecutionPort`, and a durable-write adapter for persistence.
Depends on `@koloda/ai` (stream, request, and tool-event types, and AI error mapping)
and `@koloda/app` (abort/error helpers).
Conversation documents and reducer policy still live in `@koloda/assistant-react`;
this package owns run **execution lifetime**,
**per-conversation save queue scheduling**,
and **graceful shutdown** so chat unmount does not abort background streams or dispose pending flushes.

**Task routing:** `agents/ASSISTANT-MAP.md`.
This README owns the package boundary.

## Architectural Map

- Engine: `assistant-engine.ts` — `createAssistantEngine` / `AssistantEngine`.
  Lazy per-conversation runtimes;
  typed `dispatch(command)` is the **sole execution ingress** (`submit` / `retry` / `cancel` / `suspend` / `shutdown`).
  Runtime `executeChatRun` / `retryRun` are private.
  Non-execution lifecycle: `setPersistenceHost` / `disposeConversation` / `dispose`.
- Protocol: `assistant-protocol.ts` — framework-free `AssistantCommand` and `AssistantEvent` contracts.
  Store adapters (e.g. Jotai in `@koloda/assistant-react`) translate events into reducer actions;
  the engine never emits reducer tuples.
- Execution identity / port: `assistant-execution-port.ts` — each submit/retry command
  carries immutable non-secret `AssistantExecutionIdentity` (`profileId`).
  `ConversationRuntimeTransports.executionPort` is **required**.
  The host port resolves credentials from `profileId` at call time.
  There are no `getChatStreamGenerator` / `getStreamGenerator` getters and no mutable transport slot.
- Observability: `assistant-observability.ts` — structured lifecycle records keyed by conversation/run ids,
  optional host `requestId`, command/event, prior/next status, termination reason, and save generation/attempt.
  The default logger is a no-op; tests (and optional hosts) opt in with `setAssistantStructuredLogger`.
  Persistence events: `saveStart`/`saveAck`/`saveFailed`, `deleteBegin`/`deleteCommit`/`deleteRollback`;
  engine commands and `shutdown` are recorded in `assistant-engine.ts`.
Stream start (`streamStart` + `requestId`) is recorded at the host execution port;
Electron IPC uses the same `requestId`.
Do not log token chunks, card payloads, or secrets.
- Persistence: `conversation-persistence-host.ts`, `create-conversation-save-queue.ts`,
  `create-save-scheduler.ts` — engine-owned per-conversation serialized save queues;
  failed writes retry with bounded exponential backoff + jitter; `retrySave` for explicit recovery.
  Production delete is transactional: `beginDelete` (tombstone + cancel queued + await in-flight) →
  DB delete → `commit`,
  or `rollback` (clear tombstone, preserve dirty, resume autosave).
  `SHUTDOWN_FLUSH_TIMEOUT_MS` (2000 ms) and `SHUTDOWN_SAVE_MAX_ATTEMPTS` (3)
  bound the best-effort final flush on graceful shutdown.
  `conversation-persistence-host.ts` is also exported via the `./conversation-persistence-host` subpath, for the
  Electron main process: its close deadline derives from the flush timeout, and main must not load the root barrel,
  which pulls `@koloda/app` and its compile-time Lingui macros.
- Conversation runtime: `conversation-runtime.ts` — chat/retry execution
  against the injected execution port + by-id ports (`emit`, `readConversationState`, `isRunStreaming`).
  The runtime does not decide when a conversation is saved or read; the host's event adapter does.
  At most one active execute/retry per conversation;
  a second command throws `AssistantDuplicateRunError` before occupancy is claimed.
- Controllers: `run-controller-registry.ts` — engine-owned `AbortController` map keyed by `runId`
  (cancel isolation; shutdown/dispose aborts all).
  The runtime claims a run's controller on accept, so a closed registry rejects the command synchronously.
- Types / helpers: `stream-result.ts`, `assistant-protocol.ts` (`boundRunErrorDetails`).

### Does NOT own (prevent scope creep)

- Conversation reducer, Jotai store, dirty tracking — `@koloda/assistant-react` (`src/lib/state/`)
- Repository writes / TanStack Query cache updates — `@koloda/assistant-react` (`useConversationSaveHost` write adapter)
- `RunController` UI facade / submit orchestration — `@koloda/assistant-react`
  (`src/lib/runs/`; validation + request prep in `prepare-run-request.ts`;
  command acceptance then `submitTurn` in `use-run-orchestration.ts`)
- Chat UI, cards table, settings screens — `@koloda/assistant-react` (`src/lib/ui/`)
- Provider HTTP / `AIRuntime` host adapters — `@koloda/ai` + Electron/web hosts
- Generic presentational chat chrome — `@koloda/ai-react`

## Command ingress and duplicate runs

Production submit/retry/cancel/shutdown all go through `engine.dispatch`.
`@koloda/assistant-react` prepares the command in `prepare-run-request.ts`,
then `useRunOrchestration` calls `dispatch` and only then applies `submitTurn`.
A synchronous reject (duplicate or closed engine) must not leave a streaming placeholder;
`rollbackSubmitTurn` covers a later async reject.

On accept the runtime claims the run's `AbortController` and occupancy, then starts the run body one microtask later.
No event of the run reaches the store before `submitTurn`.
A cancel, shutdown, or dispose in that gap aborts the controller.
The body checks for that abort before the provider call.
It then ends the run as an in-flight abort would, and the provider is never called.
Same-tick duplicate submit/retry throws `AssistantDuplicateRunError`.
UI disable-submit is not sufficient.

## Graceful shutdown

On real unload (`pagehide`),
the application-shell host dispatches a typed `shutdown` command via `shutdownAssistantGracefully`
(best-effort in browsers/web — the platform does not await flush promises).
A bfcache `pagehide` (`PageTransitionEvent.persisted === true`) skips terminal shutdown
so a later `pageshow` can reuse the same engine.
Electron additionally runs a main-process window-close handshake
(`apps/electron` `window-close-coordinator` + renderer `installElectronCloseCoordination`)
that requests shutdown,
awaits a bounded ack, then allows close (or force-destroys after `WINDOW_CLOSE_SHUTDOWN_TIMEOUT_MS`).
Concurrent unload + IPC callers share one engine shutdown promise (single-flight)
so acknowledgement waits for the joined flush:

1. Interrupt every `streaming` run in memory (`interrupted` / `app_shutdown`) and dirty the originating conversation.
2. Abort all in-flight stream controllers.
3. `flushAllBounded(SHUTDOWN_FLUSH_TIMEOUT_MS)` — best-effort durable flush within **2000 ms**;
   in-flight writes may still complete after the timeout.

A host that can resume dispatches `suspend` instead (`suspendAssistant`): the phone does when the app goes to the
background, since Android may kill it there without a further signal.
Suspend runs steps 1 to 3 and leaves the engine running, so the next submit is accepted.
A save that still fails after step 3 is retried from then on; a shutdown makes no further attempt.

Orphaned `streaming` checkpoints left on disk after a crash are normalized to
`interrupted` / `crash_recovery` on restore (`@koloda/assistant-react`).

## Read next

- `agents/ASSISTANT-MAP.md` — task routing
- `docs/specs/ASSISTANT-CONVERSATIONS.md` — run lifecycle and streaming rules
- `docs/specs/ASSISTANT-CONVERSATION-LIST.md` — delete behavior the save queue must uphold
- `docs/specs/ASSISTANT-CARD-GENERATION.md` — card proposal behavior

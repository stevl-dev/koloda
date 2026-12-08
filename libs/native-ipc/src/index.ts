// Machine-checked contract for the full desktop renderer<->main IPC surface:
// - `DataIpc`: data, AI, media, sync, and optimizer commands (`apps/electron/src/*-ipc.ts`), which the renderer
//   calls through its typed `invoke`;
// - `WindowIpc`: the window and close-handshake ack commands (`src/window-ipc.ts`);
// - `PushIpc`: the main-to-renderer push channels, sent through `sendPush` and received through `subscribe`.
//
// Each command maps to `{ args; result }` — the shapes crossing
// `window.electronAPI.invoke` before `toWire`/`fromWire` coercion. The data commands come from `HostCommands`
// (`crates/koloda-host`), one channel per `renderer` command, named after it; the AI, media, sync, and optimizer
// commands are declared here.
//
// INVARIANT: there is deliberately no channel for a `main-only` command, so `HostDataIpc` leaves each out.
// AI profile secrets load main-side only (`ai-ipc.ts`), and a stored file's path stays in main (`media-protocol.ts`).
import type { AIModel, ChatStreamChunk, ChatStreamRequest, SettingsChange, StreamUsage } from "@koloda/ai";
import type {
  CreateSpaceData,
  ImportMode,
  IssuedPairing,
  JoinData,
  JoinedSpace,
  PreviewRequest,
  SpacePreview,
  SyncDevice,
  SyncStatus,
} from "@koloda/app";
import type {
  HostCommandArgs,
  HostCommandResult,
  RendererCommandName,
  SeedSettings,
  SyncEvent,
  SyncStarter,
} from "@koloda/native-host";
import type { AlgorithmOptimization, Attachment } from "@koloda/srs";

/**
 * Main-to-renderer push channel for AI streaming (see `AiStreamEvent`).
 * Single source of truth for `ai-ipc.ts` and the renderer runtime adapter.
 */
export const AI_STREAM_CHANNEL = "ai:stream";

/** Main-to-renderer push channel for the settings changes `change_settings` saved (see `AiSettingsSavedEvent`). */
export const AI_SETTINGS_SAVED_CHANNEL = "ai:settings-saved";

/** Main-to-renderer push channel for sync engine events (see `SyncEvent`). */
export const SYNC_EVENT_CHANNEL = "sync:event";

/** Main-to-renderer push channel for FSRS optimization progress (see `OptimizerProgressEvent`). */
export const OPTIMIZER_PROGRESS_CHANNEL = "optimizer:progress";

/**
 * Window-close handshake channels (see `apps/electron/src/window-close-coordinator.ts`
 * and `apps/electron-react/src/app/electron-close-coordination.ts`).
 * Single source of truth — do not redeclare these literals elsewhere.
 */

/** Main → renderer: begin interrupt + bounded persistence flush. */
export const APP_SHUTDOWN_REQUEST_CHANNEL = "app:shutdown-request";

/** Renderer → main: interrupt + flush settled (or bounded flush timed out in renderer). */
export const APP_SHUTDOWN_ACK_CHANNEL = "app:shutdown-ack";

/** Renderer → main titlebar window controls. Single source of truth — do not redeclare these literals elsewhere. */

export const WINDOW_MAXIMIZE_CHANNEL = "window:maximize";

export const WINDOW_SET_TITLE_BAR_OVERLAY_CHANNEL = "window:set-title-bar-overlay";

export const WINDOW_SET_WINDOW_BUTTON_POSITION_CHANNEL = "window:set-window-button-position";

/** Payload of `WINDOW_SET_TITLE_BAR_OVERLAY_CHANNEL`: Electron's overlay accepts only rgba/hsla/hex colours. */
export type TitlebarOverlayOptions = { color: string; symbolColor: string; height: number };

/** Payload of `WINDOW_SET_WINDOW_BUTTON_POSITION_CHANNEL`. */
export type WindowButtonPositionOptions = { titlebarHeight: number };

/** Window and close-handshake commands, registered by `apps/electron/src/window-ipc.ts`. */
export interface WindowIpc {
  [APP_SHUTDOWN_ACK_CHANNEL]: { args: undefined; result: void };
  [WINDOW_MAXIMIZE_CHANNEL]: { args: undefined; result: void };
  [WINDOW_SET_TITLE_BAR_OVERLAY_CHANNEL]: { args: TitlebarOverlayOptions; result: void };
  [WINDOW_SET_WINDOW_BUTTON_POSITION_CHANNEL]: { args: WindowButtonPositionOptions; result: void };
}

export type WindowChannel = keyof WindowIpc;

/**
 * The preload's `window.electronAPI`: `apps/electron/src/preload.ts` `satisfies` it, and the renderer's global uses it.
 * `invoke` is untyped transport for every channel. The renderer's typed `invoke` checks data channels against
 * `DataIpc`; the window and shutdown channels go by the constants above.
 */
export type ElectronBridge = {
  invoke: (channel: string, args?: unknown) => Promise<unknown>;
  // The path of a dropped, picked, or pasted file, or "" for one that has none, such as pasted data.
  getPathForFile: (file: File) => string;
  on: (channel: string, callback: (...args: unknown[]) => void) => () => void;
  getZoomFactor: () => number;
  getZoomLevel: () => number;
  onZoomFactorChanged: (callback: (zoomFactor: number) => void) => () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  setZoomLevel: (level: number) => void;
};

/**
 * Events streamed main-to-renderer on `AI_STREAM_CHANNEL`, all keyed by
 * `requestId` so concurrent runs can be correlated and aborted individually.
 */
export type AiStreamEvent =
  | { requestId: string; type: "chunk"; chunk: ChatStreamChunk }
  | { requestId: string; type: "toolCall"; call: { id: string; name: string; input: unknown } }
  | { requestId: string; type: "toolResult"; callId: string; output?: unknown; error?: string }
  | { requestId: string; type: "done"; usage?: StreamUsage }
  | { requestId: string; type: "error"; code: string; message: string };

/**
 * The changes one `change_settings` call saved, sent on `AI_SETTINGS_SAVED_CHANNEL` to the window whose run made it.
 * Not keyed by `requestId`: it is sent even after the run ended, when nothing listens for the run's stream.
 */
export type AiSettingsSavedEvent = { changes: SettingsChange[] };

/**
 * Training progress of one `cmd_optimize_algorithm` run, sent on `OPTIMIZER_PROGRESS_CHANNEL`
 * to the window that started it. `current` counts up to `total` training steps.
 */
export type OptimizerProgressEvent = { requestId: string; current: number; total: number };

/** Main-to-renderer pushes, each channel to its payload; main sends and the renderer subscribes through this map. */
export interface PushIpc {
  [AI_STREAM_CHANNEL]: AiStreamEvent;
  [AI_SETTINGS_SAVED_CHANNEL]: AiSettingsSavedEvent;
  [SYNC_EVENT_CHANNEL]: SyncEvent;
  [OPTIMIZER_PROGRESS_CHANNEL]: OptimizerProgressEvent;
  [APP_SHUTDOWN_REQUEST_CHANNEL]: undefined;
}

export type PushChannel = keyof PushIpc;

/** The data commands the renderer may call, each channel named after its command (`@koloda/native-host`). */
export type HostDataIpc = {
  [C in RendererCommandName]: { args: HostCommandArgs<C>; result: HostCommandResult<C> };
};

export interface DataIpc extends HostDataIpc {
  // Media commands (`media-ipc.ts`): the fetch runs in main, which CORS does not apply to. Main reads a card's audio
  // or video file by its path, or from the runs of one pasted with no path, and sends none of its bytes back.
  cmd_add_attachment_from_url: { args: { url: string }; result: Attachment };
  cmd_add_media_file: { args: { path: string }; result: Attachment };
  // One run of at most 8 MiB, base64, in order from offset 0; the last adds the file, and the others answer `null`.
  cmd_add_media_run: {
    args: { pasteId: string; offset: number; bytes: string; isLast: boolean };
    result: Attachment | null;
  };

  // AI assistant commands (`ai-ipc.ts`). Secrets load main-side only.
  // `cmd_ai_chat_stream` returns immediately; the run streams events on
  // `AI_STREAM_CHANNEL`, all keyed by `requestId`.
  cmd_ai_list_models: { args: { profileId: string }; result: AIModel[] };
  cmd_ai_chat_stream: { args: { requestId: string; profileId: string; request: ChatStreamRequest }; result: void };
  cmd_ai_abort: { args: { requestId: string }; result: void };

  // Sync commands (`sync-ipc.ts`). Engine events stream on `SYNC_EVENT_CHANNEL`.
  cmd_sync_start: { args: { starter: SyncStarter }; result: SyncStatus };
  cmd_sync_status: { args: undefined; result: SyncStatus };
  cmd_sync_nudge: { args: undefined; result: void };
  cmd_sync_create_space: { args: { data: CreateSpaceData }; result: SyncStatus };
  cmd_sync_issue_pairing: { args: undefined; result: IssuedPairing };
  cmd_sync_devices: { args: undefined; result: SyncDevice[] };
  cmd_sync_revoke_device: { args: { id: string }; result: void };
  cmd_sync_detach: { args: undefined; result: SyncStatus };
  cmd_sync_preview: { args: { data: PreviewRequest }; result: SpacePreview };
  // `settings` seed a blank database only; a used one keeps its own.
  cmd_sync_join: { args: { data: JoinData & { settings: SeedSettings } }; result: JoinedSpace };
  cmd_sync_import: { args: { mode: ImportMode }; result: SyncStatus };
  cmd_sync_accept_restore: { args: undefined; result: SyncStatus };
  // The OS host name, which main reads; the default name of this device in a space.
  cmd_sync_device_name: { args: undefined; result: string };

  // Optimizer commands (`optimizer-ipc.ts`). A run resolves with its result when it ends, cancelled or not;
  // meanwhile its progress streams on `OPTIMIZER_PROGRESS_CHANNEL`, keyed by `requestId`.
  cmd_optimize_algorithm: { args: { requestId: string; id: string }; result: AlgorithmOptimization };
  cmd_cancel_algorithm_optimization: { args: { requestId: string }; result: void };
}

export type DataChannel = keyof DataIpc;

/**
 * Channels registered by `ai-ipc.ts` (secrets-capable main-side glue) rather
 * than by the data handler table in `data-ipc.ts`.
 */
export type AiChannel = "cmd_ai_list_models" | "cmd_ai_chat_stream" | "cmd_ai_abort";

/** Channels registered by `media-ipc.ts` (network and file access in main) rather than by `data-ipc.ts`. */
export type MediaChannel = "cmd_add_attachment_from_url" | "cmd_add_media_file" | "cmd_add_media_run";

/** Channels registered by `sync-ipc.ts`, which hands the engine main's event broadcaster. */
export type SyncChannel =
  | "cmd_sync_start"
  | "cmd_sync_status"
  | "cmd_sync_nudge"
  | "cmd_sync_create_space"
  | "cmd_sync_issue_pairing"
  | "cmd_sync_devices"
  | "cmd_sync_revoke_device"
  | "cmd_sync_detach"
  | "cmd_sync_preview"
  | "cmd_sync_join"
  | "cmd_sync_import"
  | "cmd_sync_accept_restore"
  | "cmd_sync_device_name";

/** Channels registered by `optimizer-ipc.ts`, which sends progress to the window that started the run. */
export type OptimizerChannel = "cmd_optimize_algorithm" | "cmd_cancel_algorithm_optimization";

/** Channels served by `data-ipc.ts`, one per `renderer` data command. */
export type DataOnlyChannel = RendererCommandName;

export type IpcArgs<C extends DataChannel> = DataIpc[C]["args"];

export type IpcResult<C extends DataChannel> = DataIpc[C]["result"];

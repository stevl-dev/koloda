// Hand-written mirror of the NAPI `KolodaDb` class surface
// (`src-rust/src/lib.rs`, JS names = camelCased method names).
//
// Every data command goes through `call`, typed from the generated `HostCommands` (`@koloda/native-host`); `data-ipc.ts` and
// `media-ipc.ts` forward its JSON to the renderer, and main's own reads go through `command`. The sync and optimizer methods stay their own.
// Every method that waits returns a Promise: the addon runs data commands on its database thread, in call order. The two
// that add a card file run on a media thread, ordered with the others only by awaiting them.
//
// INVARIANT: a `main-only` command has no renderer channel (`data-ipc.ts` registers `renderer` commands only). Only
// `ai-ipc.ts` calls `get_ai_profile_secrets`, `media-ipc.ts` `add_attachment` and `add_attachment_file`, and
// `media-protocol.ts` `get_attachment_file`.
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
  HostCommandName,
  HostCommandResult,
  SeedSettings,
  SyncEvent,
  SyncStarter,
} from "@koloda/native-host";
// WHY: deep import — the root barrel reaches `@koloda/app`, which re-exports Lingui macros (as in `data-ipc.ts`).
import { fromWire } from "@koloda/native-host/wire";
import type { Wire } from "@koloda/native-host/wire";
import type { OptimizerProgressEvent } from "@koloda/native-ipc";
import type { AlgorithmOptimization } from "@koloda/srs";

/** What the engine sends the `syncStart` callback: main logs `error` and forwards the rest as a `SyncEvent`. */
export type SyncEngineEvent = SyncEvent | { type: "error"; message: string };

type OptimizeAlgorithmParams = { requestId: string; id: string };

type OnOptimizerProgress = (event: OptimizerProgressEvent) => void;

export interface KolodaDb {
  // WHY: one method for every data command (`crates/koloda-host`). The result is the addon's JSON, not revived by
  // `fromWire`, so its type keeps each timestamp a string; the renderer's `invoke` revives what main forwards.
  call<C extends HostCommandName>(name: C, args: HostCommandArgs<C>): Promise<Wire<HostCommandResult<C>>>;

  // WHY: Sync runs on a worker of its own, because its host calls wait on the network.
  syncStart(starter: SyncStarter, onEvent: (event: SyncEngineEvent) => void): Promise<SyncStatus>;
  // WHY: On the database worker: it only reads.
  syncStatus(): Promise<SyncStatus>;
  // WHY: Synchronous: it only fires a trigger, so it never waits behind a call on the network.
  syncNudge(): void;
  syncCreateSpace(data: CreateSpaceData): Promise<SyncStatus>;
  syncIssuePairing(): Promise<IssuedPairing>;
  syncDevices(): Promise<SyncDevice[]>;
  syncRevokeDevice(params: { id: string }): Promise<void>;
  syncDetach(): Promise<SyncStatus>;
  syncPreview(data: PreviewRequest): Promise<SpacePreview>;
  syncJoin(data: JoinData & { settings: SeedSettings }): Promise<JoinedSpace>;
  syncImport(params: { mode: ImportMode }): Promise<SyncStatus>;
  syncAcceptRestore(): Promise<SyncStatus>;

  // WHY: FSRS optimizer runs queue on a thread of their own; `onProgress` gets this run's training progress.
  optimizeAlgorithm(params: OptimizeAlgorithmParams, onProgress: OnOptimizerProgress): Promise<AlgorithmOptimization>;
  // WHY: Synchronous: it only flags the run, which then resolves as cancelled.
  cancelAlgorithmOptimization(params: { requestId: string }): void;
}

// WHY: main's own reads see the shapes the renderer and the phone see, so shared tool code may do date math.
export async function command<C extends HostCommandName>(
  db: Pick<KolodaDb, "call">,
  name: C,
  args: HostCommandArgs<C>,
): Promise<HostCommandResult<C>> {
  return fromWire<HostCommandResult<C>>(await db.call(name, args));
}

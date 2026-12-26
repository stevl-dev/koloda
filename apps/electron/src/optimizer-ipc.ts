import type { OptimizerChannel, OptimizerProgressEvent } from "@koloda/native-ipc";
import { OPTIMIZER_PROGRESS_CHANNEL } from "@koloda/native-ipc";
import { handleIpc, onPageGone, sendPush } from "./ipc-handlers";
import type { KolodaDb } from "./koloda-db";

type OptimizerDb = Pick<KolodaDb, "optimizeAlgorithm" | "cancelAlgorithmOptimization">;

export function registerOptimizerIpc(db: OptimizerDb) {
  handleIpc<OptimizerChannel>({
    cmd_optimize_algorithm: async (event, args) => {
      const sender = event.sender;
      // WHY: training runs for seconds on its own thread; a page that is gone can no longer show or apply the result.
      const stopWatching = onPageGone(sender, () => db.cancelAlgorithmOptimization({ requestId: args.requestId }));
      try {
        return await db.optimizeAlgorithm(args, (progress: OptimizerProgressEvent) => {
          if (!sender.isDestroyed()) sendPush(sender, OPTIMIZER_PROGRESS_CHANNEL, progress);
        });
      } finally {
        stopWatching();
      }
    },
    cmd_cancel_algorithm_optimization: (_event, args) => {
      db.cancelAlgorithmOptimization(args);
    },
  });
}

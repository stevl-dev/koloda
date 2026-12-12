import type { OptimizerQueries } from "@koloda/core-react";
import { OPTIMIZER_PROGRESS_CHANNEL } from "@koloda/native-ipc";
import type { Algorithm, ApplyAlgorithmOptimizationData } from "@koloda/srs";
import { invoke, subscribe } from "./electron";

export const createOptimizerQueries = (): OptimizerQueries => ({
  optimizeAlgorithm: async ({ id, onProgress, signal }) => {
    const requestId = crypto.randomUUID();
    // INVARIANT: listen before invoking, so the first progress event is not missed.
    const unsubscribe = subscribe(OPTIMIZER_PROGRESS_CHANNEL, (event) => {
      const { requestId: eventRequestId, current, total } = event;
      if (eventRequestId === requestId) onProgress({ current, total });
    });
    const cancel = () => {
      void invoke("cmd_cancel_algorithm_optimization", { requestId }).catch(() => {});
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const run = invoke("cmd_optimize_algorithm", { requestId, id });
      // WHY: an abort before the start fires no event; cancel after the start so main already knows the run.
      if (signal.aborted) cancel();
      return await run;
    } finally {
      signal.removeEventListener("abort", cancel);
      unsubscribe();
    }
  },
  applyOptimizationMutation: () => ({
    mutationFn: (data: ApplyAlgorithmOptimizationData) => invoke("apply_algorithm_optimization", data),
  }),
  rescheduleAlgorithmCardsMutation: () => ({
    mutationFn: (id: Algorithm["id"]) => invoke("reschedule_algorithm_cards", { id }),
  }),
});

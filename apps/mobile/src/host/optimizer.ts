import type { OptimizationProgress, OptimizerQueries } from "@koloda/core-react";
import type { Algorithm, AlgorithmOptimization, ApplyAlgorithmOptimizationData } from "@koloda/srs";
import { command, read } from "./facade";
import type { KolodaFacade } from "./facade";

// WHY: the phone's JS takes no callbacks from Rust (`src-rust/src/sync.rs`, `EventQueue`), so it reads a run's
// progress on an interval instead; desktop's addon pushes it every 200 ms.
export const PROGRESS_POLL_MS = 250;

// The FSRS optimizer on the phone (`docs/specs/ALGORITHMS.md` §Optimization), over the façade's optimizer calls.
export const createOptimizerQueries = (facade: KolodaFacade): OptimizerQueries => ({
  optimizeAlgorithm: async ({ id, onProgress, signal }) => {
    const requestId = facade.newId();
    // INVARIANT: registered before it starts and before any cancel, so a cancel right after the start finds the run.
    facade.registerAlgorithmOptimization(requestId);
    const cancel = () => facade.cancelAlgorithmOptimization(requestId);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    let reported: string | undefined;
    const poll = setInterval(() => {
      const progress = facade.algorithmOptimizationProgress(requestId);
      if (progress === undefined || progress === reported) return;
      reported = progress;
      onProgress(JSON.parse(progress) as OptimizationProgress);
    }, PROGRESS_POLL_MS);
    try {
      return await read<AlgorithmOptimization>(() => facade.optimizeAlgorithm(requestId, id));
    } finally {
      clearInterval(poll);
      signal.removeEventListener("abort", cancel);
    }
  },
  applyOptimizationMutation: () => ({
    mutationFn: (data: ApplyAlgorithmOptimizationData) => command(facade, "apply_algorithm_optimization", data),
  }),
  rescheduleAlgorithmCardsMutation: () => ({
    mutationFn: (id: Algorithm["id"]) => command(facade, "reschedule_algorithm_cards", { id }),
  }),
});

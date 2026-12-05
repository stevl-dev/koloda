import { fakeFacade } from "../test/fake-facade";
import { createOptimizerQueries, PROGRESS_POLL_MS } from "./optimizer";

const NOT_ENOUGH = JSON.stringify({ status: "notEnoughData", reviews: 3 });

function settleable() {
  let settle!: (json: string) => void;
  const run = new Promise<string>((resolve) => (settle = resolve));
  return { run, settle };
}

describe("createOptimizerQueries", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("reports progress once per change while the run goes, and stops reading it once the run settles", async () => {
    const { run, settle } = settleable();
    const answers: (string | undefined)[] = [
      undefined,
      '{"current":0,"total":10}',
      '{"current":0,"total":10}',
      '{"current":4,"total":10}',
    ];
    const read = jest.fn(() => answers.shift());
    const facade = fakeFacade({
      newId: () => "run",
      optimizeAlgorithm: () => run,
      algorithmOptimizationProgress: read,
    });
    const onProgress = jest.fn();

    const outcome = createOptimizerQueries(facade).optimizeAlgorithm({
      id: "preset",
      onProgress,
      signal: new AbortController().signal,
    });
    jest.advanceTimersByTime(4 * PROGRESS_POLL_MS);
    settle(NOT_ENOUGH);
    await expect(outcome).resolves.toEqual({ status: "notEnoughData", reviews: 3 });
    const readsAtSettle = read.mock.calls.length;
    jest.advanceTimersByTime(4 * PROGRESS_POLL_MS);

    expect(onProgress.mock.calls).toEqual([[{ current: 0, total: 10 }], [{ current: 4, total: 10 }]]);
    expect(read).toHaveBeenCalledTimes(readsAtSettle);
  });

  it("registers the run before starting it, and cancels it on abort", async () => {
    const { run, settle } = settleable();
    const calls: string[] = [];
    const facade = fakeFacade({
      newId: () => "run",
      registerAlgorithmOptimization: (requestId) => void calls.push(`register ${requestId}`),
      optimizeAlgorithm: (requestId) => {
        calls.push(`start ${requestId}`);
        return run;
      },
      cancelAlgorithmOptimization: (requestId) => {
        calls.push(`cancel ${requestId}`);
        settle(JSON.stringify({ status: "cancelled" }));
      },
    });
    const controller = new AbortController();

    const outcome = createOptimizerQueries(facade).optimizeAlgorithm({
      id: "preset",
      onProgress: () => {},
      signal: controller.signal,
    });
    controller.abort();

    await expect(outcome).resolves.toEqual({ status: "cancelled" });
    expect(calls).toEqual(["register run", "start run", "cancel run"]);
  });

  it("cancels a run whose signal was aborted before it started", async () => {
    const { run, settle } = settleable();
    const cancel = jest.fn(() => settle(JSON.stringify({ status: "cancelled" })));
    const facade = fakeFacade({
      newId: () => "run",
      optimizeAlgorithm: () => run,
      cancelAlgorithmOptimization: cancel,
    });
    const controller = new AbortController();
    controller.abort();

    const outcome = createOptimizerQueries(facade).optimizeAlgorithm({
      id: "preset",
      onProgress: () => {},
      signal: controller.signal,
    });

    await expect(outcome).resolves.toEqual({ status: "cancelled" });
    expect(cancel).toHaveBeenCalledWith("run");
  });
});

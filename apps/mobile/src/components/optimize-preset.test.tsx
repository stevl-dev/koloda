import { queryKeys } from "@koloda/core-react";
import type { Algorithm } from "@koloda/srs";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { algorithm, DECK, renderWithQueries } from "../test/cards";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { OptimizePreset } from "./optimize-preset";

const ID = DECK.algorithmId;
const BASED_ON = algorithm().content;
const FOUND_WEIGHTS = "0.2, 1.2, 3.1";
const SCORES = { current: { logLoss: 0.4321, rmse: 0.0812 }, optimized: { logLoss: 0.4012, rmse: 0.0654 } };

// A run the test settles: the façade's optimization resolves with what `settle` passes.
function pendingRun() {
  let settle!: (result: unknown) => void;
  const run = new Promise<string>((resolve) => (settle = (result) => resolve(JSON.stringify(result))));
  return { run, settle };
}

async function renderScreen(overrides: FakeFacadeOverrides) {
  const onDone = jest.fn();
  const rendered = await renderWithQueries(<OptimizePreset algorithmId={ID} onDone={onDone} />, {
    newId: () => "run",
    ...overrides,
  });
  return { ...rendered, onDone };
}

describe("OptimizePreset", () => {
  it("starts at once and shows the run's progress", async () => {
    const { run, settle } = pendingRun();
    const optimizeAlgorithm = jest.fn(() => run);
    await renderScreen({
      optimizeAlgorithm,
      cancelAlgorithmOptimization: () => settle({ status: "cancelled" }),
      algorithmOptimizationProgress: () => JSON.stringify({ current: 3, total: 4 }),
    });

    expect(optimizeAlgorithm).toHaveBeenCalledWith("run", ID);
    expect(screen.getByText("Fitting the weights to your reviews…")).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByText("75%")).toBeOnTheScreen());
  });

  it("cancels the run and leaves on Cancel", async () => {
    const { run, settle } = pendingRun();
    const cancelAlgorithmOptimization = jest.fn(() => settle({ status: "cancelled" }));
    const { onDone } = await renderScreen({ optimizeAlgorithm: () => run, cancelAlgorithmOptimization });

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(cancelAlgorithmOptimization).toHaveBeenCalledWith("run");
    expect(onDone).toHaveBeenCalled();
  });

  it("cancels a running optimization when the screen goes away", async () => {
    const { run, settle } = pendingRun();
    const cancelAlgorithmOptimization = jest.fn(() => settle({ status: "cancelled" }));
    await renderScreen({ optimizeAlgorithm: () => run, cancelAlgorithmOptimization });

    await screen.unmount();

    expect(cancelAlgorithmOptimization).toHaveBeenCalledWith("run");
  });

  it("says when there are not enough reviews, and offers only Close", async () => {
    const { onDone } = await renderScreen({
      optimizeAlgorithm: () => Promise.resolve(JSON.stringify({ status: "notEnoughData", basedOn: BASED_ON })),
    });

    await waitFor(() => expect(screen.getByText(/Not enough reviews yet/)).toBeOnTheScreen());
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(onDone).toHaveBeenCalled();
  });

  it("shows the reviews used and both scores when the current weights fit best, with nothing to apply", async () => {
    await renderScreen({
      optimizeAlgorithm: () =>
        Promise.resolve(JSON.stringify({ status: "noImprovement", reviewCount: 120, basedOn: BASED_ON, ...SCORES })),
    });

    await waitFor(() =>
      expect(screen.getByText("The current weights already fit your reviews best.")).toBeOnTheScreen(),
    );
    expect(screen.getByText("Based on 120 reviews.")).toBeOnTheScreen();
    expect(screen.getByText("0.4321")).toBeOnTheScreen();
    expect(screen.getByText("0.0654")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
  });

  it("applies new weights against the parameters the run read, rescheduling by default, and leaves", async () => {
    const applied = algorithm({ content: { ...BASED_ON, weights: FOUND_WEIGHTS } });
    const applyAlgorithmOptimization = jest.fn((_data: string) => Promise.resolve(JSON.stringify(applied)));
    const { client, onDone } = await renderScreen({
      optimizeAlgorithm: () =>
        Promise.resolve(
          JSON.stringify({ status: "improved", reviewCount: 1, basedOn: BASED_ON, weights: FOUND_WEIGHTS, ...SCORES }),
        ),
      applyAlgorithmOptimization,
    });

    await waitFor(() => expect(screen.getByText("Based on 1 review.")).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(JSON.parse(applyAlgorithmOptimization.mock.calls[0][0])).toEqual({
      id: ID,
      basedOn: BASED_ON,
      weights: FOUND_WEIGHTS,
      reschedule: true,
    });
    expect(client.getQueryData<Algorithm>(queryKeys.algorithms.detail(ID))?.content).toMatchObject({
      weights: FOUND_WEIGHTS,
    });
  });

  it("keeps due dates when rescheduling is turned off", async () => {
    const applyAlgorithmOptimization = jest.fn((_data: string) => Promise.resolve(JSON.stringify(algorithm())));
    const { onDone } = await renderScreen({
      optimizeAlgorithm: () =>
        Promise.resolve(
          JSON.stringify({ status: "improved", reviewCount: 1, basedOn: BASED_ON, weights: FOUND_WEIGHTS, ...SCORES }),
        ),
      applyAlgorithmOptimization,
    });

    await fireEvent(await screen.findByLabelText("Reschedule due dates"), "valueChange", false);
    await fireEvent.press(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(JSON.parse(applyAlgorithmOptimization.mock.calls[0][0]).reschedule).toBe(false);
  });

  it("shows a refused apply's error and stays; Try again runs again with rescheduling on", async () => {
    const optimizeAlgorithm = jest.fn(() =>
      Promise.resolve(
        JSON.stringify({ status: "improved", reviewCount: 9, basedOn: BASED_ON, weights: FOUND_WEIGHTS, ...SCORES }),
      ),
    );
    const { onDone } = await renderScreen({
      optimizeAlgorithm,
      applyAlgorithmOptimization: () => Promise.reject({ tag: "App", inner: { code: "algorithms.optimizer.stale" } }),
    });

    await fireEvent(await screen.findByLabelText("Reschedule due dates"), "valueChange", false);
    await fireEvent.press(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/parameters changed after the optimization started/);
    expect(onDone).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));

    expect(optimizeAlgorithm).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText("Reschedule due dates")).toHaveProp("value", true);
  });

  it("discards new weights without applying them", async () => {
    const applyAlgorithmOptimization = jest.fn();
    const { onDone } = await renderScreen({
      optimizeAlgorithm: () =>
        Promise.resolve(
          JSON.stringify({ status: "improved", reviewCount: 9, basedOn: BASED_ON, weights: FOUND_WEIGHTS, ...SCORES }),
        ),
      applyAlgorithmOptimization,
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Discard" })).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole("button", { name: "Discard" }));

    expect(onDone).toHaveBeenCalled();
    expect(applyAlgorithmOptimization).not.toHaveBeenCalled();
  });
});

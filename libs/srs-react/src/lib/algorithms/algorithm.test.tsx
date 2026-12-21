import { AppError } from "@koloda/app";
import { langAtom, optimizerQueriesAtom, queriesAtom, queryKeys } from "@koloda/core-react";
import type { OptimizerQueries, Queries } from "@koloda/core-react";
import type * as CoreReact from "@koloda/core-react";
import type { Algorithm as AlgorithmType, UpdateAlgorithmData } from "@koloda/srs";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { createAlgorithm, createQueryClient, testId } from "../../test/test-helpers";
import { Algorithm } from "./algorithm";

vi.mock("@lingui/react", () => ({
  useLingui: () => ({
    _: (message: { toString(): string }) => message.toString(),
  }),
}));

// WHY: NumberFlow renders its digits inside a custom element that jsdom leaves empty.
vi.mock("@number-flow/react", () => ({
  default: ({ value }: { value: number }) => <span>{value}</span>,
  NumberFlowGroup: ({ children }: PropsWithChildren) => <>{children}</>,
}));

// WHY: the form timestamps use the `Trans` macro, which the test config does not compile.
vi.mock("@lingui/react/macro", () => ({ Trans: ({ children }: PropsWithChildren) => <>{children}</> }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@koloda/core-react", async (importOriginal) => {
  const actual = await importOriginal<typeof CoreReact>();
  return {
    ...actual,
    useAppHotkey: () => {},
    useHotkeyScope: () => {},
    useHotkeysSettings: () => ({
      ui: { close: ["Escape"] },
      form: { submit: ["Control+Enter"], reset: ["Escape"] },
    }),
  };
});

const ALGORITHM = createAlgorithm({ id: testId(1), title: "FSRS" });

function setUp(optimizer: OptimizerQueries | null) {
  const calls: string[] = [];
  const update = vi.fn(async ({ values }: UpdateAlgorithmData): Promise<AlgorithmType> => {
    calls.push("update");
    return { ...ALGORITHM, ...values };
  });
  const reschedule = vi.fn(async (_id: string) => {
    calls.push("reschedule");
  });
  const queries: Partial<Queries> = {
    getSettingsQuery: (name) => ({ queryKey: queryKeys.settings.detail(name), queryFn: async () => null }),
    getAlgorithmQuery: (id) => ({ queryKey: queryKeys.algorithms.detail(id), queryFn: async () => ALGORITHM }),
    getAlgorithmsQuery: () => ({ queryKey: queryKeys.algorithms.all(), queryFn: async () => [ALGORITHM] }),
    getAlgorithmDecksQuery: (id) => ({ queryKey: queryKeys.algorithms.decks(id), queryFn: async () => [] }),
    updateAlgorithmMutation: () => ({ mutationFn: update }),
    cloneAlgorithmMutation: () => ({ mutationFn: async () => ALGORITHM }),
    deleteAlgorithmMutation: () => ({ mutationFn: async () => undefined }),
  };
  const store = createStore();
  store.set(queriesAtom, queries as Queries);
  store.set(
    optimizerQueriesAtom,
    optimizer && { ...optimizer, rescheduleAlgorithmCardsMutation: () => ({ mutationFn: reschedule }) },
  );
  store.set(langAtom, "en");
  // WHY: the route loads the algorithm before the editor mounts; a form created without it has no array fields yet.
  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.algorithms.detail(ALGORITHM.id), ALGORITHM);

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </QueryClientProvider>
    );
  }

  const { container } = render(<Algorithm id={ALGORITHM.id} />, { wrapper: Wrapper });
  return { container, calls, update, reschedule };
}

const OPTIMIZER: OptimizerQueries = {
  optimizeAlgorithm: async () => ({ status: "cancelled" }),
  applyOptimizationMutation: () => ({ mutationFn: async () => ALGORITHM }),
  rescheduleAlgorithmCardsMutation: () => ({ mutationFn: async () => {} }),
};

const RESCHEDULE = { name: "algorithm.reschedule.label" } as const;

async function changeMaximumInterval(value: string) {
  const input = await screen.findByRole("textbox", { name: "algorithm.inputs.maximum-interval.label" });
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

async function save(container: HTMLElement) {
  await act(async () => {
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);
  });
}

describe("Algorithm", () => {
  it("reschedules after saving a new maximum interval, unless the option is turned off", async () => {
    const { container, calls, reschedule } = setUp(OPTIMIZER);

    await changeMaximumInterval("365");
    expect(screen.getByRole("switch", RESCHEDULE)).toHaveProperty("checked", true);
    await save(container);

    await waitFor(() => expect(calls).toEqual(["update", "reschedule"]));
    expect(reschedule.mock.calls[0]?.[0]).toBe(ALGORITHM.id);
    expect(screen.queryByRole("switch", RESCHEDULE)).toBeNull();

    await changeMaximumInterval("400");
    fireEvent.click(screen.getByRole("switch", RESCHEDULE));
    await save(container);

    await waitFor(() => expect(calls).toEqual(["update", "reschedule", "update"]));
  });

  it("shows a failed reschedule's error and keeps the save", async () => {
    const { container, update, reschedule } = setUp(OPTIMIZER);
    reschedule.mockRejectedValueOnce(new AppError("not-found.algorithms.reschedule.algorithm"));

    await changeMaximumInterval("365");
    await save(container);

    expect(await screen.findByText("not-found.algorithms.reschedule.algorithm")).toBeTruthy();
    expect(update).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "algorithm.inputs.maximum-interval.label" })).toHaveProperty(
      "value",
      "365",
    );
  });

  it("offers no reschedule for a change that does not set due times", async () => {
    setUp(OPTIMIZER);

    fireEvent.click(await screen.findByRole("switch", { name: "algorithm.inputs.is-fuzz-enabled.label" }));

    expect(screen.queryByRole("switch", RESCHEDULE)).toBeNull();
  });

  it("offers no reschedule without the native optimizer", async () => {
    setUp(null);

    await changeMaximumInterval("365");

    expect(screen.queryByRole("switch", RESCHEDULE)).toBeNull();
  });
});

import { DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import type { ResolvedLearningSettings } from "@koloda/app";
import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { PropsWithChildren } from "react";
import { describe, expect, it, vi } from "vitest";
import { LEARNING_SYNC_GROUPS, UNLIMITED_OFF_VALUES } from "./learning-form";
import { DailyLimitCapField, SettingsLearning } from "./settings-learning";

// WORKAROUND: jsdom lacks getAnimations; react-aria's SharedElementTransition under the toggle group
// throws without it once the selection moves.
if (!Element.prototype.getAnimations) {
  Element.prototype.getAnimations = () => [];
}

function renderSettingsLearning(data: ResolvedLearningSettings) {
  const setSettings = vi.fn(async ({ content }: { content: ResolvedLearningSettings }) => ({
    name: "learning",
    content,
  }));
  const queries = {
    getAlgorithmsQuery: () => ({ queryKey: ["algorithms"], queryFn: async () => [] }),
    getTemplatesQuery: () => ({ queryKey: ["templates"], queryFn: async () => [] }),
    setSettingsMutation: () => ({ mutationFn: setSettings }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </QueryClientProvider>
    );
  }

  const view = render(<SettingsLearning data={data} />, { wrapper: Wrapper });
  return { ...view, queryClient, setSettings };
}

describe("SettingsLearning", () => {
  it("marks today's totals stale after a save, since they carry the limits and the day window", async () => {
    const { container, queryClient, setSettings } = renderSettingsLearning(DEFAULT_LEARNING_SETTINGS);
    const totalsKey = queryKeys.lessons.todayReviewTotals();
    queryClient.setQueryData(totalsKey, {});
    expect(queryClient.getQueryState(totalsKey)?.isInvalidated).toBe(false);

    fireEvent.submit(container.querySelector("form")!);

    await waitFor(() => expect(setSettings).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(queryClient.getQueryState(totalsKey)?.isInvalidated).toBe(true));
  });

  it("saves the typed-answer options the user chose", async () => {
    const { container, setSettings } = renderSettingsLearning(DEFAULT_LEARNING_SETTINGS);

    fireEvent.click(screen.getByText("settings.learning.typed-answer.diff.word"));
    fireEvent.click(screen.getByRole("switch", { name: "settings.learning.typed-answer.match-case" }));
    fireEvent.click(screen.getByRole("switch", { name: "settings.learning.typed-answer.match-punctuation" }));
    fireEvent.submit(container.querySelector("form")!);

    await waitFor(() => expect(setSettings).toHaveBeenCalledTimes(1));
    expect(setSettings.mock.calls[0]![0].content.typedAnswer).toEqual({
      ...DEFAULT_LEARNING_SETTINGS.typedAnswer,
      diff: "word",
      matchCase: true,
      matchPunctuation: false,
    });
  });

  it("does not start a second save while the first is pending", async () => {
    const { container, setSettings } = renderSettingsLearning(DEFAULT_LEARNING_SETTINGS);
    setSettings.mockImplementation(() => new Promise<never>(() => {}));
    const form = container.querySelector("form")!;

    fireEvent.submit(form);
    await waitFor(() => expect(setSettings).toHaveBeenCalledTimes(1));
    fireEvent.submit(form);
    await act(async () => {});

    expect(setSettings).toHaveBeenCalledTimes(1);
  });
});

describe("DailyLimitCapField", () => {
  it("writes null when Unlimited is turned on and restores the last number when turned off", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DailyLimitCapField
        label="Total"
        unlimitedLabel="Unlimited"
        unlimitedName="Total unlimited"
        unlimitedOffValue={200}
        value={8}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole("switch", { name: "Total unlimited" }));
    expect(onChange).toHaveBeenLastCalledWith(null);

    rerender(
      <DailyLimitCapField
        label="Total"
        unlimitedLabel="Unlimited"
        unlimitedName="Total unlimited"
        unlimitedOffValue={200}
        value={null}
        onChange={onChange}
      />,
    );
    expect((screen.getByRole("textbox", { name: "Total" }) as HTMLInputElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("switch", { name: "Total unlimited" }));
    expect(onChange).toHaveBeenLastCalledWith(8);
  });

  it("writes its first-setup number, not a hard zero, when a cap that loaded as unlimited turns Unlimited off", () => {
    const onChange = vi.fn();
    render(
      <DailyLimitCapField
        label="Learn"
        unlimitedLabel="Unlimited"
        unlimitedName="Learn unlimited"
        unlimitedOffValue={200}
        value={null}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole("switch", { name: "Learn unlimited" }));
    expect(onChange).toHaveBeenLastCalledWith(200);
  });

  it("keeps the last number when the field is cleared, since a cap has no error code for NaN", () => {
    const onChange = vi.fn();
    render(
      <DailyLimitCapField
        label="Total"
        unlimitedLabel="Unlimited"
        unlimitedName="Total unlimited"
        unlimitedOffValue={200}
        value={8}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Total" }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("8");
  });

  it("keeps the last number when a cleared field loses focus, not the minimum 0 that means none today", () => {
    const onChange = vi.fn();
    render(
      <DailyLimitCapField
        label="Total"
        unlimitedLabel="Unlimited"
        unlimitedName="Total unlimited"
        unlimitedOffValue={200}
        value={8}
        onChange={onChange}
      />,
    );
    const input = screen.getByRole("textbox", { name: "Total" }) as HTMLInputElement;

    input.focus();
    fireEvent.change(input, { target: { value: "" } });
    input.blur();

    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("8");
  });
});

// WHY: `cargo test` checks the same file against the sync field-group registry, so a list that matches it refreshes
// every group a sync can change. File shape: `crates/koloda/tests/cases/README.md` (§Editor sync groups).
const EDITOR_SYNC_GROUPS_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../crates/koloda/tests/cases/editor-sync-groups.json",
);

describe("UNLIMITED_OFF_VALUES", () => {
  // WHY: Learn starts unlimited, so it has no first-setup number to match.
  it("fills in the first-setup numbers of Total, New, and Review", () => {
    const { total, untouched, review } = DEFAULT_LEARNING_SETTINGS.dailyLimits;
    expect(UNLIMITED_OFF_VALUES).toMatchObject({ total, untouched: untouched.value, review: review.value });
  });
});

describe("LEARNING_SYNC_GROUPS", () => {
  it("refreshes the path of every edited learning field group", () => {
    const entries = JSON.parse(readFileSync(EDITOR_SYNC_GROUPS_FILE, "utf8")) as Array<{
      kind: string;
      groups: Record<string, string | null>;
    }>;
    const entry = entries.find((candidate) => candidate.kind === "settings.learning");
    const paths = Object.values(entry?.groups ?? {}).filter((path) => path !== null);
    expect([...LEARNING_SYNC_GROUPS].sort()).toEqual(paths.sort());
  });
});

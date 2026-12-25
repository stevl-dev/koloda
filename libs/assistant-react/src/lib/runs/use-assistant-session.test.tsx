import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQueryClient } from "../../test/test-helpers";
import { ensureAssistantEngine } from "./assistant-engine-instance";
import { resetAssistantEngineForTests } from "./assistant-persistence-host";
import { useAssistantSession } from "./use-assistant-session";

describe("useAssistantSession", () => {
  // WHY: the package's test files share one worker, so an engine another file bound would refuse this store.
  beforeEach(resetAssistantEngineForTests);
  afterEach(resetAssistantEngineForTests);

  // WHY: both chats memoize a finished turn on these callbacks; a new one per render renders every turn again.
  it("keeps the callbacks a turn takes across renders", () => {
    const store = createStore();
    store.set(queriesAtom, {
      getSettingsQuery: () => ({ queryKey: queryKeys.settings.detail("ai"), queryFn: async () => null }),
    } as unknown as Queries);
    ensureAssistantEngine(store);
    const queryClient = createQueryClient();
    const onStartNewConversation = () => {};
    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useAssistantSession({
          onStartNewConversation,
          profileId: "prof-1",
          modelId,
          modelName: undefined,
          modelParameters: [],
        }),
      {
        initialProps: { modelId: "model-1" },
        wrapper: ({ children }: PropsWithChildren) => (
          <QueryClientProvider client={queryClient}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
          </QueryClientProvider>
        ),
      },
    );
    const { retry, revert } = result.current.controller;

    rerender({ modelId: "model-2" });

    expect(result.current.controller.retry).toBe(retry);
    expect(result.current.controller.revert).toBe(revert);
  });
});

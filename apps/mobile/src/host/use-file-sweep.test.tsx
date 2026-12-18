import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { fakeFacade } from "../test/fake-facade";
import { createMobileQueries } from "./queries";
import { MobileQueriesContext } from "./queries-context";
import { useFileSweep } from "./use-file-sweep";

const NOW = 1_760_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("useFileSweep", () => {
  it("sweeps card and conversation files once per app session, once the database is ready, keeping a day", async () => {
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    const sweepAttachments = jest.fn((_args: string) => Promise.resolve("null"));
    const sweepConversationAttachments = jest.fn((_args: string) => Promise.resolve("null"));
    const queries = createMobileQueries(fakeFacade({ sweepAttachments, sweepConversationAttachments }));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        <MobileQueriesContext.Provider value={queries}>{children}</MobileQueriesContext.Provider>
      </QueryClientProvider>
    );

    const first = await renderHook(({ isReady }: { isReady: boolean }) => useFileSweep(isReady), {
      wrapper,
      initialProps: { isReady: false },
    });
    expect(sweepAttachments).not.toHaveBeenCalled();
    expect(sweepConversationAttachments).not.toHaveBeenCalled();
    await first.rerender({ isReady: true });
    await waitFor(() => expect(sweepAttachments).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(sweepConversationAttachments).toHaveBeenCalledTimes(1));
    await renderHook(() => useFileSweep(true), { wrapper });

    expect(sweepAttachments).toHaveBeenCalledTimes(1);
    expect(sweepConversationAttachments).toHaveBeenCalledTimes(1);
    for (const sweep of [sweepAttachments, sweepConversationAttachments]) {
      expect(JSON.parse(sweep.mock.calls[0][0])).toEqual({ createdBefore: NOW - DAY_MS });
    }
  });
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { fakeFacade } from "../test/fake-facade";
import { createMobileQueries } from "./queries";
import { MobileQueriesContext } from "./queries-context";
import { useConversationFileSweep } from "./use-conversation-file-sweep";

const NOW = 1_760_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("useConversationFileSweep", () => {
  it("sweeps once per app session, once the database is ready, keeping a day of files", async () => {
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    const sweepConversationAttachments = jest.fn((_args: string) => Promise.resolve("null"));
    const queries = createMobileQueries(fakeFacade({ sweepConversationAttachments }), "/cache");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        <MobileQueriesContext.Provider value={queries}>{children}</MobileQueriesContext.Provider>
      </QueryClientProvider>
    );

    const first = await renderHook(({ isReady }: { isReady: boolean }) => useConversationFileSweep(isReady), {
      wrapper,
      initialProps: { isReady: false },
    });
    expect(sweepConversationAttachments).not.toHaveBeenCalled();
    await first.rerender({ isReady: true });
    await waitFor(() => expect(sweepConversationAttachments).toHaveBeenCalledTimes(1));
    await renderHook(() => useConversationFileSweep(true), { wrapper });

    expect(sweepConversationAttachments).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sweepConversationAttachments.mock.calls[0][0])).toEqual({ createdBefore: NOW - DAY_MS });
  });
});

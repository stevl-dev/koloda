import {
  darkThemeAtom,
  dateFormatAtom,
  langAtom,
  lightThemeAtom,
  motionSettingAtom,
  queriesAtom,
  schemeAtom,
  timeFormatAtom,
} from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { PropsWithChildren } from "react";
import { describe, expect, it } from "vitest";
import { useGlobalSync } from "./use-global-sync";

describe("useGlobalSync", () => {
  it("applies every saved interface setting but the language, which stays this device's", async () => {
    const rows: Record<string, unknown> = {
      interface: {
        name: "interface",
        content: {
          language: "ru",
          scheme: "dark",
          lightTheme: "atom-one-light",
          darkTheme: "atom-one-dark",
          motion: "off",
          dateFormat: "dd.MM.yyyy",
          timeFormat: "HH:mm",
        },
      },
      learning: null,
    };
    const queries = {
      getSettingsQuery: (name: string) => ({ queryKey: ["settings", name], queryFn: async () => rows[name] }),
    } as unknown as Queries;
    const store = createStore();
    store.set(queriesAtom, queries);
    store.set(langAtom, "en");
    store.set(schemeAtom, "light");
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    function Wrapper({ children }: PropsWithChildren) {
      return (
        <QueryClientProvider client={queryClient}>
          <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
      );
    }

    renderHook(() => useGlobalSync(), { wrapper: Wrapper });

    // The row has loaded once its scheme is applied
    await waitFor(() => expect(store.get(schemeAtom)).toBe("dark"));
    expect(store.get(lightThemeAtom)).toBe("atom-one-light");
    expect(store.get(darkThemeAtom)).toBe("atom-one-dark");
    expect(store.get(motionSettingAtom)).toBe("off");
    expect(store.get(dateFormatAtom)).toBe("dd.MM.yyyy");
    expect(store.get(timeFormatAtom)).toBe("HH:mm");
    expect(store.get(langAtom)).toBe("en");
  });
});

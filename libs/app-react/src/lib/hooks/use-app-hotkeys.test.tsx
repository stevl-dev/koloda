import { DEFAULT_HOTKEYS_SETTINGS } from "@koloda/app";
import type { Scheme } from "@koloda/app";
import { langAtom, queriesAtom, schemeAtom, useHotkeyScope } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it } from "vitest";
import { useAppHotkeys } from "./use-app-hotkeys";

function Probe() {
  useHotkeyScope("navigation", "enable", true);
  useAppHotkeys();
  return <p>ready</p>;
}

type Patch = { name: string; content: Record<string, string> };

const TOGGLE_HOTKEYS = { ui: { toggleColorScheme: ["Q"], toggleLanguage: ["W"] } };

async function renderAppHotkeys(scheme: Scheme, lang: string, hotkeys: object = TOGGLE_HOTKEYS) {
  const patches: Patch[] = [];
  const queries = {
    getSettingsQuery: (name: string) => ({
      queryKey: ["settings", name],
      queryFn: async () => (name === "hotkeys" ? { name, content: hotkeys } : null),
    }),
    patchSettingsMutation: () => ({
      mutationFn: async (data: Patch) => {
        patches.push(data);
        return undefined;
      },
    }),
  } as unknown as Queries;
  const store = createStore();
  store.set(queriesAtom, queries);
  store.set(schemeAtom, scheme);
  store.set(langAtom, lang);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // WHY: `useAppHotkeys` navigates, so it needs a real router; a module mock of the router would leak to sibling
  // files under `isolate: false`.
  const router = createRouter({
    routeTree: createRootRoute({ component: Probe }),
    history: createMemoryHistory(),
  });

  render(
    <QueryClientProvider client={queryClient}>
      <JotaiProvider store={store}>
        <RouterProvider router={router} />
      </JotaiProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("ready");
  // The bindings arrive with the hotkeys row
  await waitFor(() => expect(queryClient.getQueryData(["settings", "hotkeys"])).toBeTruthy());

  return { store, patches, router };
}

function pressKey(init: KeyboardEventInit) {
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent("keyup", { ...init, bubbles: true }));
  });
}

function press(key: string) {
  pressKey({ key: key.toLowerCase(), code: `Key${key}` });
}

describe("useAppHotkeys toggles", () => {
  it("cycles the color scheme light, dark, system, light and saves only the scheme", async () => {
    const { store, patches } = await renderAppHotkeys("light", "en");

    for (const expected of ["dark", "system", "light"]) {
      press("Q");
      await waitFor(() => expect(store.get(schemeAtom)).toBe(expected));
    }

    expect(patches).toEqual([
      { name: "interface", content: { scheme: "dark" } },
      { name: "interface", content: { scheme: "system" } },
      { name: "interface", content: { scheme: "light" } },
    ]);
  });

  it("cycles the offered languages and saves only the language", async () => {
    const { store, patches } = await renderAppHotkeys("light", "en");

    for (const expected of ["ru", "en"]) {
      press("W");
      await waitFor(() => expect(store.get(langAtom)).toBe(expected));
    }

    expect(patches).toEqual([
      { name: "interface", content: { language: "ru" } },
      { name: "interface", content: { language: "en" } },
    ]);
    expect(store.get(schemeAtom)).toBe("light");
  });
});

describe("useAppHotkeys navigation", () => {
  it.each([
    { key: "H", path: "/dashboard" },
    { key: "S", path: "/statistics" },
    { key: "D", path: "/decks" },
    { key: "P", path: "/algorithms" },
    { key: "T", path: "/templates" },
    { key: "A", path: "/ai" },
  ])("opens $path with $key by default", async ({ key, path }) => {
    const { router } = await renderAppHotkeys("light", "en", DEFAULT_HOTKEYS_SETTINGS);

    press(key);

    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  });

  it("opens /settings with Mod+, by default", async () => {
    const { router } = await renderAppHotkeys("light", "en", DEFAULT_HOTKEYS_SETTINGS);

    pressKey({ key: ",", code: "Comma", ctrlKey: true });

    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  });
});

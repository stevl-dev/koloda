import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// WHY: `waitFor` and `findBy*` give up after 1 s by default, which a busy CI runner can pass on a correct test.
configure({ asyncUtilTimeout: process.env.CI ? 10_000 : 1_000 });

global.ResizeObserver ??= class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("@koloda/core-react", async () => {
  const { useEffect } = await import("react");
  const { matchesAnyHotkey } = await import("./lib/core/hotkeys");
  const { atom } = await import("jotai");

  return {
    motionSettingAtom: atom("system"),
    useAppHotkey: (
      hotkeys: Parameters<typeof matchesAnyHotkey>[1],
      callback: (event: KeyboardEvent) => void,
      _scope: string,
      options?: { target?: EventTarget | null },
    ) => {
      useEffect(() => {
        const target = (options?.target ?? document) as Document | HTMLElement;
        if (typeof target.addEventListener !== "function") return;

        // Guard against re-entrancy: the real select hotkey callback dispatches the same
        // key onto the listbox, which would otherwise retrigger this listener forever.
        let isHandling = false;
        const handler = (event: Event) => {
          if (isHandling) return;
          const keyboardEvent = event as KeyboardEvent;
          if (!matchesAnyHotkey(keyboardEvent, hotkeys ?? [])) return;

          isHandling = true;
          try {
            callback(keyboardEvent);
          } finally {
            isHandling = false;
          }
        };

        target.addEventListener("keydown", handler);
        return () => target.removeEventListener("keydown", handler);
      }, [callback, hotkeys, options?.target]);
    },
    useHotkeysSettings: () => ({
      ui: {
        close: ["Escape"],
        // Use non-arrow bindings so the mock can dispatch ArrowDown/Up once for RAC
        // without double-handling the same key as the listbox's native navigation.
        focusNext: ["j"],
        focusPrev: ["k"],
        toggleSidebarControls: [],
      },
      form: {
        submit: ["Mod+S"],
        reset: ["Mod+D"],
      },
    }),
    useHotkeyScope: () => {},
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
